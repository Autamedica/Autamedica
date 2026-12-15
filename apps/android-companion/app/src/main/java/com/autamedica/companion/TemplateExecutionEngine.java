package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure-Java declarative accessibility template runner and built-in catalog (#1090).
 *
 * Enforces:
 * - Single-flight execution with instant stop support.
 * - Unique element matching (ambiguity = STOP, never pick first).
 * - Explicit coordinate fallback only when declared on the step, always recorded in report.
 * - Authorization gate before irreversible steps.
 * - Full structured outcome reporting without PII.
 */
final class TemplateExecutionEngine {
    static final long POLL_INTERVAL_MS = 25L;
    private static final Pattern VAR_PATTERN = Pattern.compile("\\{\\{([a-zA-Z0-9_]+)\\}\\}");
    private static final Pattern PACKAGE_PATTERN = Pattern.compile("^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$");

    static final class PhaseRunOutcome {
        final String status;
        final String pausedReason;
        final int currentStep;
        final boolean usedCoordinateFallback;
        final long elapsedMs;
        final int executedSteps;
        final Map<String, String> extractedVariables;
        final String reportJson;

        PhaseRunOutcome(
                String status,
                String pausedReason,
                int currentStep,
                boolean usedCoordinateFallback,
                long elapsedMs,
                int executedSteps,
                Map<String, String> extractedVariables,
                String reportJson) {
            this.status = TemplateModel.safe(status);
            this.pausedReason = TemplateModel.safe(pausedReason);
            this.currentStep = currentStep;
            this.usedCoordinateFallback = usedCoordinateFallback;
            this.elapsedMs = Math.max(0L, elapsedMs);
            this.executedSteps = Math.max(0, executedSteps);
            this.extractedVariables = extractedVariables == null
                ? Collections.emptyMap()
                : new LinkedHashMap<>(extractedVariables);
            this.reportJson = TemplateModel.safe(reportJson).isEmpty() ? "{}" : reportJson;
        }
    }

    static final class RunSnapshot {
        final String runId;
        final String templateId;
        final String templateVersion;
        final String state;
        final int currentStep;
        final String pausedReason;
        final boolean usedCoordinateFallback;
        final long startedAtMs;
        final long finishedAtMs;
        final String reportJson;

        RunSnapshot(
                String runId,
                String templateId,
                String templateVersion,
                String state,
                int currentStep,
                String pausedReason,
                boolean usedCoordinateFallback,
                long startedAtMs,
                long finishedAtMs,
                String reportJson) {
            this.runId = TemplateModel.safe(runId);
            this.templateId = TemplateModel.safe(templateId);
            this.templateVersion = TemplateModel.safe(templateVersion);
            this.state = TemplateModel.safe(state);
            this.currentStep = currentStep;
            this.pausedReason = TemplateModel.safe(pausedReason);
            this.usedCoordinateFallback = usedCoordinateFallback;
            this.startedAtMs = startedAtMs;
            this.finishedAtMs = finishedAtMs;
            this.reportJson = TemplateModel.safe(reportJson).isEmpty() ? "{}" : reportJson;
        }

        boolean isOkState() {
            return "idle".equals(state)
                || "running".equals(state)
                || "completed".equals(state)
                || "batch_completed".equals(state)
                || "no_pending_groups".equals(state)
                || "no_eligible_items".equals(state);
        }

        String toJson() {
            return "{\"ok\":" + isOkState()
                + ",\"runId\":" + TemplateModel.JsonUtil.quote(runId)
                + ",\"templateId\":" + TemplateModel.JsonUtil.quote(templateId)
                + ",\"templateVersion\":" + TemplateModel.JsonUtil.quote(templateVersion)
                + ",\"state\":" + TemplateModel.JsonUtil.quote(state)
                + ",\"currentStep\":" + currentStep
                + ",\"pausedReason\":" + TemplateModel.JsonUtil.quote(pausedReason)
                + ",\"usedCoordinateFallback\":" + usedCoordinateFallback
                + ",\"startedAtMs\":" + startedAtMs
                + ",\"finishedAtMs\":" + finishedAtMs
                + ",\"report\":" + reportJson
                + "}";
        }
    }

    private final Map<String, TemplateModel.TemplateDefinition> catalog = new LinkedHashMap<>();
    private final TemplateChainExecutor chainExecutor = new TemplateChainExecutor();
    private final Object stateLock = new Object();
    private volatile boolean active;
    private volatile FlowConcurrencyGuard activeGuard;
    private volatile RunSnapshot lastSnapshot = new RunSnapshot(
        "", "", "", "idle", -1, "", false, 0L, 0L, "{}"
    );

    TemplateExecutionEngine() {
        registerBuiltIns();
    }

    private void registerBuiltIns() {
        TemplateModel.TemplateDefinition waForward = new TemplateModel.TemplateDefinition(
            WhatsAppForwardFlow.TEMPLATE_ID,
            WhatsAppForwardFlow.TEMPLATE_VERSION,
            WhatsAppForwardFlow.WHATSAPP_PACKAGE,
            "Reenvío por tandas (<=5 grupos) leyendo nodos por scroll sin tipear búsquedas, 0 contactos individuales, anti-duplicado SQLite y validación pre-envío.",
            Arrays.asList(
                new TemplateModel.TemplateStep(
                    "enumerate_picker",
                    TemplateModel.StepAction.SCROLL_FORWARD,
                    null, "", 10_000L, false, null, null
                ),
                new TemplateModel.TemplateStep(
                    "select_and_validate_batch",
                    TemplateModel.StepAction.ASSERT_STATE,
                    TemplateModel.Selector.builder()
                        .viewId("com.whatsapp:id/contactpicker_row")
                        .requireVisible(Boolean.TRUE)
                        .build(),
                    "", 5_000L, false, null, null
                ),
                new TemplateModel.TemplateStep(
                    "send_batch",
                    TemplateModel.StepAction.CLICK,
                    TemplateModel.Selector.builder()
                        .viewId("com.whatsapp:id/send")
                        .requireVisible(Boolean.TRUE)
                        .requireEnabled(Boolean.TRUE)
                        .build(),
                    "", 5_000L, true, null, null
                )
            )
        );
        catalog.put(waForward.id, waForward);
    }

    TemplateModel.TemplateDefinition getBuiltIn(String id) {
        synchronized (catalog) {
            return catalog.get(TemplateModel.safe(id).trim());
        }
    }

    List<TemplateModel.TemplateDefinition> listTemplates() {
        synchronized (catalog) {
            return new ArrayList<>(catalog.values());
        }
    }

    String listTemplatesJson() {
        List<TemplateModel.TemplateDefinition> defs = listTemplates();
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < defs.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(defs.get(i).toSummaryJson());
        }
        sb.append(']');
        return "{\"ok\":true,\"templates\":" + sb + "}";
    }

    boolean isRunning() {
        return active;
    }

    RunSnapshot getLastSnapshot() {
        return lastSnapshot;
    }

    boolean requestStop(String source) {
        FlowConcurrencyGuard guard = activeGuard;
        if (guard == null) return false;
        guard.requestStop(source);
        return true;
    }

    void onAccessibilityEvent(int eventType, String pkg, String windowClass, long nowMs) {
        onAccessibilityEvent(eventType, pkg, windowClass, FlowConcurrencyGuard.DEFAULT_DISPLAY_ID, nowMs);
    }

    void onAccessibilityEvent(int eventType, String pkg, String windowClass, int eventDisplayId, long nowMs) {
        FlowConcurrencyGuard guard = activeGuard;
        if (guard != null) {
            guard.onExternalAccessibilityEvent(eventType, pkg, windowClass, eventDisplayId, nowMs);
        }
    }

    static boolean isGuardPauseReason(String reason) {
        return "paused_user_interaction".equals(reason)
            || "stopped_by_user_or_bridge".equals(reason)
            || "screen_locked_or_off".equals(reason)
            || "accessibility_unavailable".equals(reason);
    }

    static final class ResolutionOrGuard {
        final ElementSelectorResolver.ResolutionResult resolution;
        final String guardReason;

        ResolutionOrGuard(ElementSelectorResolver.ResolutionResult resolution, String guardReason) {
            this.resolution = resolution;
            this.guardReason = guardReason;
        }
    }

    static ResolutionOrGuard resolveWithBoundedPolling(
            int index,
            List<TemplateModel.Selector> selectors,
            long timeoutMs,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            long start) {
        long clampedTimeout = Math.max(0L, timeoutMs);
        long deadline = start + clampedTimeout;
        int maxIterations = (int) Math.min(2000L, (clampedTimeout / POLL_INTERVAL_MS) + 5L);
        ElementSelectorResolver.ResolutionResult last = new ElementSelectorResolver.ResolutionResult(
            TemplateModel.ResolutionStatus.NOT_FOUND, null, 0, "element_not_found", "", ""
        );
        for (int iter = 0; iter < maxIterations; iter++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                index,
                driver.isAccessibilityConnected(),
                driver.isScreenInteractive(),
                driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return new ResolutionOrGuard(null, FlowConcurrencyGuard.toReasonCode(pre));
            }
            ElementSelectorResolver.ResolutionResult res =
                ElementSelectorResolver.resolveUniqueAnyOf(driver.captureNodes(), selectors);
            last = res;
            if (res.status != TemplateModel.ResolutionStatus.NOT_FOUND) {
                return new ResolutionOrGuard(res, null);
            }
            long now = driver.nowMs();
            if (now >= deadline) {
                return new ResolutionOrGuard(res, null);
            }
            long sleepFor = Math.min(POLL_INTERVAL_MS, Math.max(1L, deadline - now));
            driver.sleepMs(sleepFor);
        }
        return new ResolutionOrGuard(last, null);
    }

    RunSnapshot runTemplate(
            String runId,
            TemplateModel.TemplateDefinition def,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            boolean authorizedIrreversible) {
        return runTemplate(
            runId, def, Collections.emptyMap(), driver, guard, authorizedIrreversible, false
        );
    }

    RunSnapshot runTemplate(
            String runId,
            TemplateModel.TemplateDefinition def,
            Map<String, String> variables,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            boolean authorizedIrreversible,
            boolean dryRun) {
        if (def == null || def.expectedPackage.trim().isEmpty()) {
            long now = driver.nowMs();
            RunSnapshot rejected = new RunSnapshot(
                runId,
                def == null ? "" : def.id,
                def == null ? "" : def.version,
                "expected_package_required",
                -1,
                "expected_package_required",
                false,
                now,
                now,
                "{\"ok\":false,\"status\":\"expected_package_required\",\"pausedReason\":\"expected_package_required\"}"
            );
            lastSnapshot = rejected;
            return rejected;
        }
        String initialPkg = TemplateModel.safe(driver.getActivePackage());
        boolean startsWithOpenApp = !def.steps.isEmpty()
            && def.steps.get(0).action == TemplateModel.StepAction.OPEN_APP;
        if (!startsWithOpenApp && !def.expectedPackage.equals(initialPkg)) {
            long now = driver.nowMs();
            String reason = "expected=" + def.expectedPackage + ":actual=" + initialPkg;
            RunSnapshot rejected = new RunSnapshot(
                runId,
                def.id,
                def.version,
                "package_mismatch",
                -1,
                reason,
                false,
                now,
                now,
                "{\"ok\":false,\"status\":\"package_mismatch\",\"pausedReason\":"
                    + TemplateModel.JsonUtil.quote(reason) + "}"
            );
            lastSnapshot = rejected;
            return rejected;
        }

        synchronized (stateLock) {
            if (active) {
                return new RunSnapshot(
                    runId, def.id, def.version, "already_running", -1,
                    "another_flow_active", false, driver.nowMs(), driver.nowMs(), "{}"
                );
            }
            active = true;
            activeGuard = guard;
        }

        long startedAt = driver.nowMs();
        boolean usedCoordFallback = false;
        List<TemplateModel.StepOutcome> outcomes = new ArrayList<>();
        Map<String, String> extractedVars = new LinkedHashMap<>();
        String currentExpectedPkg = def.expectedPackage;
        String finalState = "completed";
        String pausedReason = "";
        int currentStep = 0;
        String baselineWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());
        guard.startMonitoring(startsWithOpenApp ? initialPkg : def.expectedPackage);

        try {
            updateSnapshot(runId, def, "running", 0, "", false, startedAt, 0L, "[]");
            for (int i = 0; i < def.steps.size(); i++) {
                currentStep = i;
                TemplateModel.TemplateStep rawStep = def.steps.get(i);
                long stepStart = driver.nowMs();

                FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                    i,
                    driver.isAccessibilityConnected(),
                    driver.isScreenInteractive(),
                    driver.isDeviceLocked()
                );
                if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                    finalState = FlowConcurrencyGuard.toReasonCode(pre);
                    String concrete = guard.getConcretePauseReason();
                    pausedReason = concrete.isEmpty() ? finalState : concrete;
                    outcomes.add(new TemplateModel.StepOutcome(
                        i, rawStep.id, rawStep.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        pausedReason, "", "", false, driver.nowMs() - stepStart
                    ));
                    break;
                }

                TemplateModel.TemplateStep step;
                try {
                    Map<String, String> mergedVars = new LinkedHashMap<>(def.defaultVariables);
                    if (variables != null) mergedVars.putAll(variables);
                    mergedVars.putAll(extractedVars);
                    step = resolveStepVariables(rawStep, mergedVars);
                } catch (IllegalArgumentException missingVar) {
                    finalState = "missing_variable";
                    pausedReason = missingVar.getMessage();
                    outcomes.add(new TemplateModel.StepOutcome(
                        i, rawStep.id, rawStep.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        pausedReason, "", "", false, driver.nowMs() - stepStart
                    ));
                    break;
                }

                if (step.action != TemplateModel.StepAction.OPEN_APP
                        && step.action != TemplateModel.StepAction.OPEN_URL) {
                    String activePkg = TemplateModel.safe(driver.getActivePackage());
                    if (!currentExpectedPkg.equals(activePkg)) {
                        finalState = "package_mismatch";
                        pausedReason = "expected=" + currentExpectedPkg + ":actual=" + activePkg;
                        outcomes.add(new TemplateModel.StepOutcome(
                            i, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                            pausedReason, activePkg, "", false, driver.nowMs() - stepStart
                        ));
                        break;
                    }
                }

                if (step.irreversible) {
                    if (dryRun) {
                        outcomes.add(new TemplateModel.StepOutcome(
                            i, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                            "dry_run_skipped_irreversible", "", "", false, 0L
                        ));
                        continue;
                    }
                    if (!authorizedIrreversible) {
                        finalState = "awaiting_authorization";
                        pausedReason = "authorization_required:" + step.id;
                        outcomes.add(new TemplateModel.StepOutcome(
                            i, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                            pausedReason, "", "", false, driver.nowMs() - stepStart
                        ));
                        break;
                    }
                }

                if (step.action != TemplateModel.StepAction.WAIT_WINDOW_CHANGE) {
                    baselineWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());
                }
                TemplateModel.StepOutcome outcome = executeSingleStep(
                    i, step, driver, guard, baselineWindowSig, extractedVars
                );
                outcomes.add(outcome);
                if (outcome.usedCoordinateFallback) usedCoordFallback = true;

                if (outcome.status != TemplateModel.ResolutionStatus.OK) {
                    if (isGuardPauseReason(outcome.message)) {
                        finalState = outcome.message;
                        String concrete = guard.getConcretePauseReason();
                        pausedReason = concrete.isEmpty() ? outcome.message : concrete;
                    } else {
                        finalState = outcome.statusCode();
                        pausedReason = outcome.message;
                    }
                    break;
                }
                if (step.action == TemplateModel.StepAction.OPEN_APP) {
                    currentExpectedPkg = step.value.trim();
                }
                if (step.action == TemplateModel.StepAction.WAIT_WINDOW_CHANGE) {
                    baselineWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());
                }
            }
        } finally {
            guard.stopMonitoring();
            synchronized (stateLock) {
                active = false;
                if (activeGuard == guard) activeGuard = null;
            }
        }

        long finishedAt = driver.nowMs();
        FlowConcurrencyGuard.PauseDetail detail = "completed".equals(finalState) ? null : guard.getPauseDetail();
        String reportJson = buildGenericReportJson(
            runId, def, finalState, pausedReason, detail, usedCoordFallback, outcomes, finishedAt - startedAt
        );
        RunSnapshot snapshot = new RunSnapshot(
            runId, def.id, def.version, finalState, currentStep, pausedReason,
            usedCoordFallback, startedAt, finishedAt, reportJson
        );
        lastSnapshot = snapshot;
        return snapshot;
    }

    RunSnapshot runWhatsAppForward(
            WhatsAppForwardFlow.ForwardRequest req,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard) {
        synchronized (stateLock) {
            if (active) {
                return new RunSnapshot(
                    req.runId, WhatsAppForwardFlow.TEMPLATE_ID, WhatsAppForwardFlow.TEMPLATE_VERSION,
                    "already_running", -1, "another_flow_active", false, driver.nowMs(), driver.nowMs(), "{}"
                );
            }
            active = true;
            activeGuard = guard;
        }

        long startedAt = driver.nowMs();
        WhatsAppForwardFlow.ForwardReport report;
        guard.startMonitoring(WhatsAppForwardFlow.WHATSAPP_PACKAGE);
        try {
            lastSnapshot = new RunSnapshot(
                req.runId, WhatsAppForwardFlow.TEMPLATE_ID, WhatsAppForwardFlow.TEMPLATE_VERSION,
                "running", 0, "", false, startedAt, 0L, "{}"
            );
            report = WhatsAppForwardFlow.execute(req, driver, dedup, guard);
        } finally {
            guard.stopMonitoring();
            synchronized (stateLock) {
                active = false;
                if (activeGuard == guard) activeGuard = null;
            }
        }

        long finishedAt = driver.nowMs();
        RunSnapshot snapshot = new RunSnapshot(
            req.runId,
            WhatsAppForwardFlow.TEMPLATE_ID,
            WhatsAppForwardFlow.TEMPLATE_VERSION,
            report.status,
            report.pausedAtStep,
            report.pausedReason,
            report.usedCoordinateFallback,
            startedAt,
            finishedAt,
            report.toJson()
        );
        lastSnapshot = snapshot;
        return snapshot;
    }

    RunSnapshot runChain(
            String chainRunId,
            TemplateModel.ChainDefinition chain,
            RuntimeTemplateRegistry registry,
            Set<String> authorizedPhases,
            boolean authorizedIrreversible,
            boolean dryRun,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard) {
        synchronized (stateLock) {
            if (active) {
                return new RunSnapshot(
                    chainRunId, chain == null ? "" : chain.id, chain == null ? "" : chain.version,
                    "already_running", -1, "another_flow_active", false, driver.nowMs(), driver.nowMs(), "{}"
                );
            }
            active = true;
            activeGuard = guard;
        }
        long startedAt = driver.nowMs();
        TemplateChainExecutor.ChainReport report;
        try {
            report = chainExecutor.executeChain(
                chainRunId, chain, registry, authorizedPhases, authorizedIrreversible, dryRun,
                this, driver, dedup, guard,
                (partial, phaseIdx) -> lastSnapshot = new RunSnapshot(
                    chainRunId, partial.chainId, partial.chainVersion, "running",
                    phaseIdx, "", partial.usedCoordinateFallback, startedAt, 0L, partial.toJson()
                )
            );
        } finally {
            guard.stopMonitoring();
            synchronized (stateLock) {
                active = false;
                if (activeGuard == guard) activeGuard = null;
            }
        }
        long finishedAt = driver.nowMs();
        RunSnapshot snap = new RunSnapshot(
            chainRunId, report.chainId, report.chainVersion, report.status,
            report.pendingPhaseIndex, report.pausedReason, report.usedCoordinateFallback,
            startedAt, finishedAt, report.toJson()
        );
        lastSnapshot = snap;
        return snap;
    }

    RunSnapshot resumeChain(
            String chainRunId,
            Set<String> additionalAuthorizedPhases,
            Map<String, String> extraVariables,
            RuntimeTemplateRegistry registry,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard) {
        synchronized (stateLock) {
            if (active) {
                return new RunSnapshot(
                    chainRunId, "", "", "already_running", -1, "another_flow_active",
                    false, driver.nowMs(), driver.nowMs(), "{}"
                );
            }
            active = true;
            activeGuard = guard;
        }
        long startedAt = driver.nowMs();
        TemplateChainExecutor.ChainReport report;
        try {
            report = chainExecutor.resumeChain(
                chainRunId, additionalAuthorizedPhases, extraVariables,
                registry, this, driver, dedup, guard,
                (partial, phaseIdx) -> lastSnapshot = new RunSnapshot(
                    chainRunId, partial.chainId, partial.chainVersion, "running",
                    phaseIdx, "", partial.usedCoordinateFallback, startedAt, 0L, partial.toJson()
                )
            );
        } finally {
            guard.stopMonitoring();
            synchronized (stateLock) {
                active = false;
                if (activeGuard == guard) activeGuard = null;
            }
        }
        long finishedAt = driver.nowMs();
        RunSnapshot snap = new RunSnapshot(
            chainRunId, report.chainId, report.chainVersion, report.status,
            report.pendingPhaseIndex, report.pausedReason, report.usedCoordinateFallback,
            startedAt, finishedAt, report.toJson()
        );
        lastSnapshot = snap;
        return snap;
    }

    PhaseRunOutcome executeTemplateStepsForChain(
            TemplateModel.TemplateDefinition def,
            Map<String, String> variables,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            boolean authorizedIrreversible,
            String expectedPkgOverride) {
        long startedAt = driver.nowMs();
        String expectedPkg = TemplateModel.safe(expectedPkgOverride).trim().isEmpty()
            ? def.expectedPackage
            : expectedPkgOverride.trim();
        String initialPkg = TemplateModel.safe(driver.getActivePackage());
        if (!expectedPkg.isEmpty() && !expectedPkg.equals(initialPkg)) {
            String reason = "expected=" + expectedPkg + ":actual=" + initialPkg;
            return new PhaseRunOutcome(
                "package_mismatch", reason, -1, false, driver.nowMs() - startedAt, 0,
                Collections.emptyMap(),
                "{\"ok\":false,\"status\":\"package_mismatch\",\"pausedReason\":"
                    + TemplateModel.JsonUtil.quote(reason) + "}"
            );
        }

        List<TemplateModel.StepOutcome> outcomes = new ArrayList<>();
        Map<String, String> extracted = new LinkedHashMap<>();
        String finalState = "completed";
        String pausedReason = "";
        int currentStep = -1;
        boolean usedCoordFallback = false;
        String baselineWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());

        for (int i = 0; i < def.steps.size(); i++) {
            currentStep = i;
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                i, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                finalState = FlowConcurrencyGuard.toReasonCode(pre);
                String concrete = guard.getConcretePauseReason();
                pausedReason = concrete.isEmpty() ? finalState : concrete;
                break;
            }
            TemplateModel.TemplateStep step;
            try {
                Map<String, String> mergedVars = new LinkedHashMap<>(def.defaultVariables);
                if (variables != null) mergedVars.putAll(variables);
                mergedVars.putAll(extracted);
                step = resolveStepVariables(def.steps.get(i), mergedVars);
            } catch (IllegalArgumentException missingVar) {
                finalState = "missing_variable";
                pausedReason = missingVar.getMessage();
                break;
            }
            if (step.irreversible && !authorizedIrreversible) {
                finalState = "authorization_required";
                pausedReason = "authorization_required:" + step.id;
                outcomes.add(new TemplateModel.StepOutcome(
                    i, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                    pausedReason, "", "", false, 0L
                ));
                break;
            }
            if (step.action != TemplateModel.StepAction.WAIT_WINDOW_CHANGE) {
                baselineWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());
            }
            TemplateModel.StepOutcome outcome = executeSingleStep(i, step, driver, guard, baselineWindowSig, extracted);
            outcomes.add(outcome);
            if (outcome.usedCoordinateFallback) usedCoordFallback = true;
            if (outcome.status != TemplateModel.ResolutionStatus.OK) {
                if (isGuardPauseReason(outcome.message)) {
                    finalState = outcome.message;
                    String concrete = guard.getConcretePauseReason();
                    pausedReason = concrete.isEmpty() ? outcome.message : concrete;
                } else {
                    finalState = outcome.statusCode();
                    pausedReason = outcome.message;
                }
                break;
            }
            if (step.action == TemplateModel.StepAction.WAIT_WINDOW_CHANGE) {
                baselineWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());
            }
        }
        long elapsed = Math.max(0L, driver.nowMs() - startedAt);
        FlowConcurrencyGuard.PauseDetail detail = "completed".equals(finalState) ? null : guard.getPauseDetail();
        String reportJson = buildGenericReportJson("chain-phase", def, finalState, pausedReason, detail, usedCoordFallback, outcomes, elapsed);
        return new PhaseRunOutcome(finalState, pausedReason, currentStep, usedCoordFallback, elapsed, outcomes.size(), extracted, reportJson);
    }

    RunSnapshot runBatchTemplate(
            TemplateBatchExecutor.BatchRequest req,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard) {
        TemplateModel.TemplateDefinition def = req.definition;
        if (def == null || def.expectedPackage.trim().isEmpty()) {
            long now = driver.nowMs();
            RunSnapshot rejected = new RunSnapshot(
                req.runId,
                def == null ? "" : def.id,
                def == null ? "" : def.version,
                "expected_package_required",
                -1,
                "expected_package_required",
                false,
                now,
                now,
                "{\"ok\":false,\"status\":\"expected_package_required\",\"pausedReason\":\"expected_package_required\"}"
            );
            lastSnapshot = rejected;
            return rejected;
        }
        String initialPkg = TemplateModel.safe(driver.getActivePackage());
        if (!def.expectedPackage.equals(initialPkg)) {
            long now = driver.nowMs();
            String reason = "expected=" + def.expectedPackage + ":actual=" + initialPkg;
            RunSnapshot rejected = new RunSnapshot(
                req.runId,
                def.id,
                def.version,
                "package_mismatch",
                -1,
                reason,
                false,
                now,
                now,
                "{\"ok\":false,\"status\":\"package_mismatch\",\"pausedReason\":"
                    + TemplateModel.JsonUtil.quote(reason) + "}"
            );
            lastSnapshot = rejected;
            return rejected;
        }

        synchronized (stateLock) {
            if (active) {
                return new RunSnapshot(
                    req.runId, def.id, def.version, "already_running", -1, "another_flow_active",
                    false, driver.nowMs(), driver.nowMs(), "{}"
                );
            }
            active = true;
            activeGuard = guard;
        }

        long startedAt = driver.nowMs();
        TemplateBatchExecutor.BatchReport report;
        guard.startMonitoring(def.expectedPackage);
        try {
            lastSnapshot = new RunSnapshot(
                req.runId, def.id, def.version, "running", 0, "", false, startedAt, 0L, "{}"
            );
            report = TemplateBatchExecutor.execute(
                req,
                this,
                driver,
                dedup,
                guard,
                (partial, stepIdx) -> lastSnapshot = new RunSnapshot(
                    req.runId, def.id, def.version, "running", stepIdx, "",
                    partial.usedCoordinateFallback, startedAt, 0L, partial.toJson()
                )
            );
        } finally {
            guard.stopMonitoring();
            synchronized (stateLock) {
                active = false;
                if (activeGuard == guard) activeGuard = null;
            }
        }

        long finishedAt = driver.nowMs();
        RunSnapshot snapshot = new RunSnapshot(
            req.runId, def.id, def.version, report.status, report.pausedAtStep, report.pausedReason,
            report.usedCoordinateFallback, startedAt, finishedAt, report.toJson()
        );
        lastSnapshot = snapshot;
        return snapshot;
    }

    TemplateModel.StepOutcome executeSingleStepForBatch(
            int index,
            TemplateModel.TemplateStep step,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            String baselineWindowSig) {
        return executeSingleStep(index, step, driver, guard, baselineWindowSig);
    }

    static TemplateModel.TemplateStep resolveStepVariables(
            TemplateModel.TemplateStep step,
            Map<String, String> variables) {
        if (step == null) return null;
        if (variables == null) variables = Collections.emptyMap();
        TemplateModel.Selector resolvedPrimary = resolveSelectorVariables(step.selector, variables);
        List<TemplateModel.Selector> resolvedAnyOf = new ArrayList<>();
        for (TemplateModel.Selector sel : step.selectorAnyOf) {
            resolvedAnyOf.add(resolveSelectorVariables(sel, variables));
        }
        List<TemplateModel.Selector> resolvedPre = new ArrayList<>();
        for (TemplateModel.Selector sel : step.preAssertAnyOf) {
            resolvedPre.add(resolveSelectorVariables(sel, variables));
        }
        TemplateModel.Selector resolvedGone = resolveSelectorVariables(step.postAssertGone, variables);
        String resolvedVal = interpolate(step.value, variables);
        return new TemplateModel.TemplateStep(
            step.id, step.action, resolvedPrimary, resolvedAnyOf, resolvedPre, resolvedGone,
            step.onPreconditionFail, step.saveAs, resolvedVal, step.timeoutMs, step.irreversible,
            step.fallbackX, step.fallbackY
        );
    }

    private static TemplateModel.Selector resolveSelectorVariables(
            TemplateModel.Selector sel,
            Map<String, String> variables) {
        if (sel == null) return null;
        return new TemplateModel.Selector(
            interpolate(sel.viewId, variables),
            interpolate(sel.textEquals, variables),
            interpolate(sel.textContains, variables),
            interpolate(sel.contentDescContains, variables),
            interpolate(sel.className, variables),
            sel.requireVisible,
            sel.requireEnabled,
            sel.requireSelected,
            sel.requireChecked,
            interpolate(sel.subtitleContains, variables)
        );
    }

    static String interpolate(String raw, Map<String, String> variables) {
        String s = TemplateModel.safe(raw);
        if (s.indexOf('{') < 0) return s;
        Matcher m = VAR_PATTERN.matcher(s);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String key = m.group(1);
            if (!variables.containsKey(key)) {
                throw new IllegalArgumentException("missing_variable:" + key);
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(TemplateModel.safe(variables.get(key))));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private TemplateModel.StepOutcome executeSingleStep(
            int index,
            TemplateModel.TemplateStep step,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            String baselineWindowSig) {
        return executeSingleStep(index, step, driver, guard, baselineWindowSig, null);
    }

    private TemplateModel.StepOutcome executeSingleStep(
            int index,
            TemplateModel.TemplateStep step,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            String baselineWindowSig,
            Map<String, String> outputVars) {
        long start = driver.nowMs();
        switch (step.action) {
            case OPEN_APP: {
                String pkg = TemplateModel.safe(step.value).trim();
                if (!PACKAGE_PATTERN.matcher(pkg).matches()) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        "invalid_package_name", "", "", false, driver.nowMs() - start
                    );
                }
                long waitMs = Math.max(500L, step.timeoutMs > 0L ? step.timeoutMs : 5_000L);
                guard.beginOwnAction(driver.nowMs(), Math.max(1_000L, waitMs));
                boolean opened = driver.openApp(pkg);
                if (!opened) {
                    guard.endOwnAction(driver.nowMs());
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        "app_launch_failed:" + pkg, "", "", false, driver.nowMs() - start
                    );
                }
                guard.updateExpectedPackage(pkg);
                long deadline = driver.nowMs() + waitMs;
                while (!pkg.equals(TemplateModel.safe(driver.getActivePackage()))) {
                    if (driver.nowMs() >= deadline) {
                        guard.endOwnAction(driver.nowMs());
                        return new TemplateModel.StepOutcome(
                            index, step.id, step.action, TemplateModel.ResolutionStatus.NOT_FOUND,
                            "app_launch_timeout:" + pkg, "", "", false, driver.nowMs() - start
                        );
                    }
                    driver.sleepMs(POLL_INTERVAL_MS);
                }
                guard.endOwnAction(driver.nowMs());
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                    "opened_app:" + pkg, "", "", false, driver.nowMs() - start
                );
            }
            case OPEN_URL: {
                String url = TemplateModel.safe(step.value).trim();
                boolean validScheme = url.startsWith("https://")
                    || url.startsWith("http://")
                    || url.startsWith("whatsapp://");
                if (!validScheme || url.length() > 2048) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        "invalid_url", "", "", false, driver.nowMs() - start
                    );
                }
                guard.beginOwnAction(driver.nowMs(), 1_000L);
                boolean ok = driver.openUrl(url);
                guard.endOwnAction(driver.nowMs());
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action,
                    ok ? TemplateModel.ResolutionStatus.OK : TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                    ok ? "opened_url" : "open_url_failed", "", "", false, driver.nowMs() - start
                );
            }
            case EXTRACT_TEXT: {
                if (step.saveAs.isEmpty()) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        "save_as_required", "", "", false, driver.nowMs() - start
                    );
                }
                ResolutionOrGuard polled = resolveWithBoundedPolling(
                    index, step.effectiveSelectors(), step.timeoutMs, driver, guard, start
                );
                if (polled.guardReason != null) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        polled.guardReason, "", "", false, driver.nowMs() - start
                    );
                }
                ElementSelectorResolver.ResolutionResult res = polled.resolution;
                if (!res.isOk()) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, res.status, res.reason,
                        res.matchedText, res.matchedViewId, false, driver.nowMs() - start
                    );
                }
                String extracted = !res.node.text.trim().isEmpty()
                    ? res.node.text.trim()
                    : res.node.contentDesc.trim();
                if (outputVars != null) {
                    outputVars.put(step.saveAs, extracted);
                }
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                    "extracted:" + step.saveAs, res.matchedText, res.matchedViewId, false, driver.nowMs() - start
                );
            }
            case BACK: {
                guard.beginOwnAction(driver.nowMs(), 900L);
                boolean ok = driver.pressBack();
                guard.endOwnAction(driver.nowMs());
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action,
                    ok ? TemplateModel.ResolutionStatus.OK : TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                    ok ? "pressed_back" : "back_failed", "", "", false, driver.nowMs() - start
                );
            }
            case SCROLL_FORWARD: {
                guard.beginOwnScroll(driver.nowMs(), 1_500L);
                boolean ok = driver.scrollForward();
                guard.endOwnScroll(driver.nowMs());
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action,
                    ok ? TemplateModel.ResolutionStatus.OK : TemplateModel.ResolutionStatus.NOT_FOUND,
                    ok ? "scrolled_forward" : "scroll_failed", "", "", false, driver.nowMs() - start
                );
            }
            case SCROLL_BACKWARD: {
                guard.beginOwnScroll(driver.nowMs(), 1_500L);
                boolean ok = driver.scrollBackward();
                guard.endOwnScroll(driver.nowMs());
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action,
                    ok ? TemplateModel.ResolutionStatus.OK : TemplateModel.ResolutionStatus.NOT_FOUND,
                    ok ? "scrolled_backward" : "scroll_failed", "", "", false, driver.nowMs() - start
                );
            }
            case WAIT_APPEAR:
                return waitForCondition(index, step, driver, guard, true, start);
            case WAIT_DISAPPEAR:
                return waitForCondition(index, step, driver, guard, false, start);
            case WAIT_WINDOW_CHANGE: {
                String beforeWindowSig = TemplateModel.safe(baselineWindowSig);
                if (beforeWindowSig.isEmpty()) {
                    beforeWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());
                }
                long deadline = start + step.timeoutMs;
                while (driver.nowMs() <= deadline) {
                    FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                        index, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
                    );
                    if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                        return new TemplateModel.StepOutcome(
                            index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                            FlowConcurrencyGuard.toReasonCode(pre), "", "", false, driver.nowMs() - start
                        );
                    }
                    String currentWindowSig = TemplateModel.safe(driver.getActiveWindowSignature());
                    if (!currentWindowSig.equals(beforeWindowSig)) {
                        return new TemplateModel.StepOutcome(
                            index, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                            "window_changed", "", "", false, driver.nowMs() - start
                        );
                    }
                    driver.sleepMs(POLL_INTERVAL_MS);
                }
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.NOT_FOUND,
                    "window_change_timeout", "", "", false, driver.nowMs() - start
                );
            }
            case ASSERT_STATE:
            case CLICK:
            case LONG_CLICK:
            case SET_TEXT:
            default: {
                ResolutionOrGuard polled = resolveWithBoundedPolling(
                    index, step.effectiveSelectors(), step.timeoutMs, driver, guard, start
                );
                if (polled.guardReason != null) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        polled.guardReason, "", "", false, driver.nowMs() - start
                    );
                }
                ElementSelectorResolver.ResolutionResult res = polled.resolution;
                if (!res.isOk()) {
                    if (res.status == TemplateModel.ResolutionStatus.NOT_FOUND
                            && step.action == TemplateModel.StepAction.CLICK
                            && step.hasExplicitCoordinateFallback()) {
                        guard.beginOwnClick(driver.nowMs(), 900L);
                        boolean tapped = driver.tapCoordinate(step.fallbackX, step.fallbackY);
                        guard.endOwnClick(driver.nowMs(), tapped);
                        return new TemplateModel.StepOutcome(
                            index, step.id, step.action,
                            tapped ? TemplateModel.ResolutionStatus.OK : TemplateModel.ResolutionStatus.NOT_FOUND,
                            tapped ? "explicit_coordinate_fallback" : "coordinate_fallback_failed",
                            "", "", true, driver.nowMs() - start
                        );
                    }
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, res.status, res.reason,
                        res.matchedText, res.matchedViewId, false, driver.nowMs() - start
                    );
                }
                if (step.action == TemplateModel.StepAction.ASSERT_STATE) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                        "ok", res.matchedText, res.matchedViewId, false, driver.nowMs() - start
                    );
                }
                boolean isClickAction = step.action == TemplateModel.StepAction.CLICK
                    || step.action == TemplateModel.StepAction.LONG_CLICK;
                if (isClickAction) {
                    guard.beginOwnClick(driver.nowMs(), 900L);
                } else {
                    guard.beginOwnAction(driver.nowMs(), 900L);
                }
                boolean ok;
                if (step.action == TemplateModel.StepAction.CLICK) {
                    ok = driver.clickNode(res.node);
                } else if (step.action == TemplateModel.StepAction.LONG_CLICK) {
                    ok = driver.longClickNode(res.node);
                } else {
                    ok = driver.setText(res.node, step.value);
                }
                if (isClickAction) {
                    guard.endOwnClick(driver.nowMs(), ok);
                } else {
                    guard.endOwnAction(driver.nowMs());
                }
                if (!ok) {
                    return new TemplateModel.StepOutcome(
                        index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                        "action_failed", res.matchedText, res.matchedViewId, false, driver.nowMs() - start
                    );
                }
                if (step.postAssertGone != null && step.postAssertGone.hasAnyLocator()) {
                    long goneDeadline = driver.nowMs() + Math.max(0L, step.timeoutMs);
                    while (true) {
                        ElementSelectorResolver.ResolutionResult goneCheck =
                            ElementSelectorResolver.resolveUnique(driver.captureNodes(), step.postAssertGone);
                        if (goneCheck.status == TemplateModel.ResolutionStatus.NOT_FOUND) {
                            break;
                        }
                        if (driver.nowMs() >= goneDeadline) {
                            return new TemplateModel.StepOutcome(
                                index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                                "post_assert_still_present", goneCheck.matchedText, goneCheck.matchedViewId,
                                false, driver.nowMs() - start
                            );
                        }
                        driver.sleepMs(POLL_INTERVAL_MS);
                    }
                }
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                    "ok", res.matchedText, res.matchedViewId, false, driver.nowMs() - start
                );
            }
        }
    }

    private TemplateModel.StepOutcome waitForCondition(
            int index,
            TemplateModel.TemplateStep step,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard,
            boolean wantAppear,
            long start) {
        long deadline = start + step.timeoutMs;
        ElementSelectorResolver.ResolutionResult last = null;
        while (true) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                index, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                    FlowConcurrencyGuard.toReasonCode(pre), "", "", false, driver.nowMs() - start
                );
            }
            last = ElementSelectorResolver.resolveUniqueAnyOf(driver.captureNodes(), step.effectiveSelectors());
            if (wantAppear && last.status == TemplateModel.ResolutionStatus.OK) {
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                    "appeared", last.matchedText, last.matchedViewId, false, driver.nowMs() - start
                );
            }
            if (wantAppear && last.status == TemplateModel.ResolutionStatus.AMBIGUOUS) {
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.AMBIGUOUS,
                    last.reason, last.matchedText, last.matchedViewId, false, driver.nowMs() - start
                );
            }
            if (!wantAppear && last.status == TemplateModel.ResolutionStatus.NOT_FOUND) {
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                    "disappeared", "", "", false, driver.nowMs() - start
                );
            }
            if (driver.nowMs() >= deadline) {
                return new TemplateModel.StepOutcome(
                    index, step.id, step.action,
                    wantAppear ? (last != null ? last.status : TemplateModel.ResolutionStatus.NOT_FOUND)
                               : TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                    wantAppear ? "wait_appear_timeout" : "wait_disappear_timeout",
                    last == null ? "" : last.matchedText,
                    last == null ? "" : last.matchedViewId,
                    false, driver.nowMs() - start
                );
            }
            driver.sleepMs(POLL_INTERVAL_MS);
        }
    }

    private void updateSnapshot(
            String runId,
            TemplateModel.TemplateDefinition def,
            String state,
            int currentStep,
            String pausedReason,
            boolean usedCoordFallback,
            long startedAt,
            long finishedAt,
            String outcomesJson) {
        lastSnapshot = new RunSnapshot(
            runId, def.id, def.version, state, currentStep, pausedReason,
            usedCoordFallback, startedAt, finishedAt, outcomesJson
        );
    }

    private static String buildGenericReportJson(
            String runId,
            TemplateModel.TemplateDefinition def,
            String finalState,
            String pausedReason,
            boolean usedCoordFallback,
            List<TemplateModel.StepOutcome> outcomes,
            long elapsedMs) {
        return buildGenericReportJson(
            runId, def, finalState, pausedReason, null, usedCoordFallback, outcomes, elapsedMs
        );
    }

    private static String buildGenericReportJson(
            String runId,
            TemplateModel.TemplateDefinition def,
            String finalState,
            String pausedReason,
            FlowConcurrencyGuard.PauseDetail pauseDetail,
            boolean usedCoordFallback,
            List<TemplateModel.StepOutcome> outcomes,
            long elapsedMs) {
        StringBuilder stepsJson = new StringBuilder("[");
        int okSteps = 0;
        long totalStepMs = 0L;
        long maxStepMs = 0L;
        for (int i = 0; i < outcomes.size(); i++) {
            if (i > 0) stepsJson.append(',');
            TemplateModel.StepOutcome outcome = outcomes.get(i);
            stepsJson.append(outcome.toJson());
            if (outcome.status == TemplateModel.ResolutionStatus.OK) okSteps++;
            totalStepMs += Math.max(0L, outcome.elapsedMs);
            maxStepMs = Math.max(maxStepMs, Math.max(0L, outcome.elapsedMs));
        }
        long avgStepMs = outcomes.isEmpty() ? 0L : totalStepMs / outcomes.size();
        stepsJson.append(']');
        String detailField = (pauseDetail != null && !"completed".equals(finalState))
            ? ",\"pauseDetail\":" + pauseDetail.toJson()
            : "";
        return "{\"ok\":" + "completed".equals(finalState)
            + ",\"runId\":" + TemplateModel.JsonUtil.quote(runId)
            + ",\"templateId\":" + TemplateModel.JsonUtil.quote(def.id)
            + ",\"templateVersion\":" + TemplateModel.JsonUtil.quote(def.version)
            + ",\"status\":" + TemplateModel.JsonUtil.quote(finalState)
            + ",\"pausedReason\":" + TemplateModel.JsonUtil.quote(pausedReason)
            + detailField
            + ",\"denominator\":{\"totalSteps\":" + def.steps.size()
            + ",\"executedSteps\":" + outcomes.size()
            + ",\"okSteps\":" + okSteps + "}"
            + ",\"usedCoordinateFallback\":" + usedCoordFallback
            + ",\"elapsedMs\":" + Math.max(0L, elapsedMs)
            + ",\"timings\":{\"totalMs\":" + Math.max(0L, elapsedMs)
            + ",\"avgStepMs\":" + avgStepMs
            + ",\"maxStepMs\":" + maxStepMs + "}"
            + ",\"steps\":" + stepsJson
            + "}";
    }
}
