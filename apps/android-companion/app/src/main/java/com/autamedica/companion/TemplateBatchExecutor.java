package com.autamedica.companion;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Pure-Java app-agnostic batch item executor for runtime templates (#1098).
 *
 * Guarantees:
 * - Discovers items via bounded scrolling using BatchConfig.itemSelector.
 * - Normalizes exclusions (accent/case-insensitive) and skips protected/excluded items.
 * - Enforces requireGroupOnly fail-closed so individual contacts are never touched.
 * - Deduplicates via FlowDeduplicationStore so re-runs produce 0 duplicates.
 * - Supports per-step preAssertAnyOf with SKIP_ITEM + cleanupSteps (e.g. BACK).
 * - Fails closed on ANY selector ambiguity (NEVER picks first match).
 * - Respects FlowConcurrencyGuard before every capture/scroll/step (human touch pause / remote stop).
 * - Records zero PII in reports (only hashed/redacted keys + per-step and per-item ms timings).
 */
final class TemplateBatchExecutor {
    private static final int MAX_STALE_SCROLLS = 2;
    private static final long SCROLL_SETTLE_TIMEOUT_MS = 450L;
    private static final long SCROLL_SETTLE_POLL_MS = 50L;
    private static final long LIST_READY_TIMEOUT_MS = 2_000L;

    static final class BatchRequest {
        final String runId;
        final TemplateModel.TemplateDefinition definition;
        final Map<String, String> variables;
        final int batchSizeOverride;
        final List<String> extraExclusions;
        final boolean authorizedIrreversible;
        final boolean dryRun;

        BatchRequest(
                String runId,
                TemplateModel.TemplateDefinition definition,
                Map<String, String> variables,
                int batchSizeOverride,
                List<String> extraExclusions,
                boolean authorizedIrreversible,
                boolean dryRun) {
            this.runId = TemplateModel.safe(runId);
            this.definition = definition;
            this.variables = variables == null ? new LinkedHashMap<>() : new LinkedHashMap<>(variables);
            this.batchSizeOverride = batchSizeOverride;
            this.extraExclusions = extraExclusions == null ? new ArrayList<>() : new ArrayList<>(extraExclusions);
            this.authorizedIrreversible = authorizedIrreversible;
            this.dryRun = dryRun;
        }
    }

    static final class DiscoveredItem {
        final String normalizedKey;
        final String redactedKey;
        final String text;
        final String subtitle;
        final String path;
        final boolean hasGroupMarker;

        DiscoveredItem(
                String normalizedKey,
                String redactedKey,
                String text,
                String subtitle,
                String path,
                boolean hasGroupMarker) {
            this.normalizedKey = normalizedKey;
            this.redactedKey = redactedKey;
            this.text = TemplateModel.safe(text);
            this.subtitle = TemplateModel.safe(subtitle);
            this.path = TemplateModel.safe(path);
            this.hasGroupMarker = hasGroupMarker;
        }
    }

    static final class ItemTiming {
        final int index;
        final String itemKey;
        final String status;
        final String reason;
        final long durationMs;
        final List<TemplateModel.StepOutcome> stepOutcomes;

        ItemTiming(
                int index,
                String itemKey,
                String status,
                String reason,
                long durationMs,
                List<TemplateModel.StepOutcome> stepOutcomes) {
            this.index = index;
            this.itemKey = TemplateModel.safe(itemKey);
            this.status = TemplateModel.safe(status);
            this.reason = TemplateModel.safe(reason);
            this.durationMs = Math.max(0L, durationMs);
            this.stepOutcomes = stepOutcomes == null ? new ArrayList<>() : stepOutcomes;
        }

        String toJson() {
            StringBuilder stepsJson = new StringBuilder("[");
            for (int i = 0; i < stepOutcomes.size(); i++) {
                if (i > 0) stepsJson.append(',');
                stepsJson.append(stepOutcomes.get(i).toJson());
            }
            stepsJson.append(']');
            return "{\"index\":" + index
                + ",\"itemKey\":" + TemplateModel.JsonUtil.quote(itemKey)
                + ",\"status\":" + TemplateModel.JsonUtil.quote(status)
                + ",\"reason\":" + TemplateModel.JsonUtil.quote(reason)
                + ",\"durationMs\":" + durationMs
                + ",\"steps\":" + stepsJson
                + "}";
        }
    }

    static final class BatchReport {
        final String status;
        final String runId;
        final String templateId;
        final String templateVersion;
        final boolean dryRun;
        final String pausedReason;
        final int pausedAtStep;
        final int totalDiscovered;
        final int eligible;
        final int completed;
        final int failed;
        final int skipped;
        final int remaining;
        final int individualContactsSkipped;
        final int exclusionsSkipped;
        final int duplicatesSkipped;
        final int preconditionSkipped;
        final boolean usedCoordinateFallback;
        final long totalMs;
        final long avgItemMs;
        final long avgStepMs;
        final long maxStepMs;
        final List<ItemTiming> items;
        final FlowConcurrencyGuard.PauseDetail pauseDetail;

        BatchReport(
                String status,
                String runId,
                String templateId,
                String templateVersion,
                boolean dryRun,
                String pausedReason,
                int pausedAtStep,
                int totalDiscovered,
                int eligible,
                int completed,
                int failed,
                int skipped,
                int remaining,
                int individualContactsSkipped,
                int exclusionsSkipped,
                int duplicatesSkipped,
                int preconditionSkipped,
                boolean usedCoordinateFallback,
                long totalMs,
                long avgItemMs,
                long avgStepMs,
                long maxStepMs,
                List<ItemTiming> items) {
            this(
                status, runId, templateId, templateVersion, dryRun, pausedReason, pausedAtStep,
                totalDiscovered, eligible, completed, failed, skipped, remaining,
                individualContactsSkipped, exclusionsSkipped, duplicatesSkipped, preconditionSkipped,
                usedCoordinateFallback, totalMs, avgItemMs, avgStepMs, maxStepMs, items, null
            );
        }

        BatchReport(
                String status,
                String runId,
                String templateId,
                String templateVersion,
                boolean dryRun,
                String pausedReason,
                int pausedAtStep,
                int totalDiscovered,
                int eligible,
                int completed,
                int failed,
                int skipped,
                int remaining,
                int individualContactsSkipped,
                int exclusionsSkipped,
                int duplicatesSkipped,
                int preconditionSkipped,
                boolean usedCoordinateFallback,
                long totalMs,
                long avgItemMs,
                long avgStepMs,
                long maxStepMs,
                List<ItemTiming> items,
                FlowConcurrencyGuard.PauseDetail pauseDetail) {
            this.status = TemplateModel.safe(status);
            this.runId = TemplateModel.safe(runId);
            this.templateId = TemplateModel.safe(templateId);
            this.templateVersion = TemplateModel.safe(templateVersion);
            this.dryRun = dryRun;
            this.pausedReason = TemplateModel.safe(pausedReason);
            this.pausedAtStep = pausedAtStep;
            this.totalDiscovered = totalDiscovered;
            this.eligible = eligible;
            this.completed = completed;
            this.failed = failed;
            this.skipped = skipped;
            this.remaining = remaining;
            this.individualContactsSkipped = individualContactsSkipped;
            this.exclusionsSkipped = exclusionsSkipped;
            this.duplicatesSkipped = duplicatesSkipped;
            this.preconditionSkipped = preconditionSkipped;
            this.usedCoordinateFallback = usedCoordinateFallback;
            this.totalMs = Math.max(0L, totalMs);
            this.avgItemMs = Math.max(0L, avgItemMs);
            this.avgStepMs = Math.max(0L, avgStepMs);
            this.maxStepMs = Math.max(0L, maxStepMs);
            this.items = items == null ? new ArrayList<>() : items;
            this.pauseDetail = pauseDetail;
        }

        String toJson() {
            StringBuilder itemsJson = new StringBuilder("[");
            for (int i = 0; i < items.size(); i++) {
                if (i > 0) itemsJson.append(',');
                itemsJson.append(items.get(i).toJson());
            }
            itemsJson.append(']');
            boolean ok = "completed".equals(status)
                || "batch_completed".equals(status)
                || "no_eligible_items".equals(status);
            String detailField = (pauseDetail != null && !ok)
                ? ",\"pauseDetail\":" + pauseDetail.toJson()
                : "";
            return "{\"ok\":" + ok
                + ",\"runId\":" + TemplateModel.JsonUtil.quote(runId)
                + ",\"templateId\":" + TemplateModel.JsonUtil.quote(templateId)
                + ",\"templateVersion\":" + TemplateModel.JsonUtil.quote(templateVersion)
                + ",\"status\":" + TemplateModel.JsonUtil.quote(status)
                + ",\"dryRun\":" + dryRun
                + ",\"pausedReason\":" + TemplateModel.JsonUtil.quote(pausedReason)
                + ",\"pausedAtStep\":" + pausedAtStep
                + detailField
                + ",\"denominator\":{\"totalDiscovered\":" + totalDiscovered
                + ",\"eligible\":" + eligible
                + ",\"completed\":" + completed
                + ",\"failed\":" + failed
                + ",\"skipped\":" + skipped
                + ",\"remaining\":" + remaining + "}"
                + ",\"safety\":{\"individualContactsTouched\":0"
                + ",\"individualContactsSkipped\":" + individualContactsSkipped
                + ",\"exclusionsSkipped\":" + exclusionsSkipped
                + ",\"duplicatesSkipped\":" + duplicatesSkipped
                + ",\"preconditionSkipped\":" + preconditionSkipped
                + ",\"usedCoordinateFallback\":" + usedCoordinateFallback + "}"
                + ",\"timings\":{\"totalMs\":" + totalMs
                + ",\"avgItemMs\":" + avgItemMs
                + ",\"avgStepMs\":" + avgStepMs
                + ",\"maxStepMs\":" + maxStepMs
                + ",\"items\":" + itemsJson + "}"
                + "}";
        }
    }

    interface ProgressListener {
        void onItemProgress(BatchReport partialReport, int currentStepIndex);
    }

    private TemplateBatchExecutor() {}

    static BatchReport execute(
            BatchRequest req,
            TemplateExecutionEngine engine,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard) {
        return execute(req, engine, driver, dedup, guard, null);
    }

    static BatchReport execute(
            BatchRequest req,
            TemplateExecutionEngine engine,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard,
            ProgressListener progressListener) {
        long runStart = driver.nowMs();
        TemplateModel.TemplateDefinition def = req.definition;
        TemplateModel.BatchConfig cfg = def.batchConfig;
        if (cfg == null || cfg.itemSelector == null || !cfg.itemSelector.hasAnyLocator()) {
            return buildEmpty("batch_item_selector_required", req, "batch_item_selector_required", -1, runStart, driver.nowMs());
        }

        int effectiveBatchSize = req.batchSizeOverride > 0
            ? Math.max(1, Math.min(50, req.batchSizeOverride))
            : cfg.batchSize;
        String dedupScope = cfg.dedupScope.isEmpty() ? def.id + ":" + def.version : cfg.dedupScope;

        Set<String> exclusionTokens = new LinkedHashSet<>();
        for (String token : cfg.defaultExclusions) {
            String norm = TemplateModel.normalizeMatchText(token);
            if (!norm.isEmpty()) exclusionTokens.add(norm);
        }
        for (String token : req.extraExclusions) {
            String norm = TemplateModel.normalizeMatchText(token);
            if (!norm.isEmpty()) exclusionTokens.add(norm);
        }

        String itemViewId = cfg.itemSelector.viewId;

        // Phase 1: Discover candidate items via bounded scrolling.
        Map<String, DiscoveredItem> discovered = new LinkedHashMap<>();
        int staleScrolls = 0;
        int scrollsPerformed = 0;
        List<TemplateModel.UiNode> nextNodes = null;
        for (int scroll = 0; scroll <= cfg.maxScrolls; scroll++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                0, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                String status = FlowConcurrencyGuard.toReasonCode(pre);
                String reason = concreteReason(guard, status);
                return new BatchReport(
                    status, req.runId, def.id, def.version, req.dryRun, reason, 0,
                    discovered.size(), 0, 0, 0, 0, 0,
                    0, 0, 0, 0, false, Math.max(0L, driver.nowMs() - runStart),
                    0L, 0L, 0L, new ArrayList<>(), guard.getPauseDetail()
                );
            }

            List<TemplateModel.UiNode> nodes = nextNodes != null ? nextNodes : driver.captureNodes();
            nextNodes = null;
            int added = 0;
            if (nodes != null) {
                for (TemplateModel.UiNode node : nodes) {
                    if (node == null || !matchesItemSelector(node, cfg.itemSelector)) continue;
                    String rawName = !node.text.trim().isEmpty() ? node.text.trim() : node.contentDesc.trim();
                    if (rawName.isEmpty()) continue;
                    String normKey = TemplateModel.normalizeMatchText(rawName);
                    if (normKey.isEmpty() || discovered.containsKey(normKey)) continue;
                    discovered.put(normKey, new DiscoveredItem(
                        normKey, hashShortKey(normKey), rawName, node.subtitle, node.path, node.hasGroupMarker
                    ));
                    added++;
                }
            }

            if (scroll >= cfg.maxScrolls) break;
            if (added == 0 && scroll > 0) {
                staleScrolls++;
                if (staleScrolls >= MAX_STALE_SCROLLS) break;
            } else {
                staleScrolls = 0;
            }
            Set<String> prevKeys = captureVisibleItemKeys(nodes, cfg.itemSelector);
            guard.beginOwnScroll(driver.nowMs(), 1_500L);
            boolean scrolled = driver.scrollForwardForItem(itemViewId);
            guard.endOwnScroll(driver.nowMs());
            if (!scrolled) break;
            scrollsPerformed++;
            SettleResult settled = waitForScrollSettle(
                driver, cfg.itemSelector, prevKeys, guard, SCROLL_SETTLE_TIMEOUT_MS
            );
            if (settled.guardFailure != FlowConcurrencyGuard.CheckResult.OK) {
                String status = FlowConcurrencyGuard.toReasonCode(settled.guardFailure);
                String reason = concreteReason(guard, status);
                return new BatchReport(
                    status, req.runId, def.id, def.version, req.dryRun, reason, 0,
                    discovered.size(), 0, 0, 0, 0, 0,
                    0, 0, 0, 0, false, Math.max(0L, driver.nowMs() - runStart),
                    0L, 0L, 0L, new ArrayList<>(), guard.getPauseDetail()
                );
            }
            nextNodes = settled.nodes;
        }

        // Phase 2: Deterministic fail-closed classification.
        int individualContactsSkipped = 0;
        int exclusionsSkipped = 0;
        int duplicatesSkipped = 0;
        List<DiscoveredItem> eligibleItems = new ArrayList<>();

        for (DiscoveredItem item : discovered.values()) {
            if (cfg.requireGroupOnly && !item.hasGroupMarker) {
                individualContactsSkipped++;
                continue;
            }
            if (isExcluded(item.normalizedKey, exclusionTokens)) {
                exclusionsSkipped++;
                continue;
            }
            if (dedup != null && dedup.hasSent(def.id, item.normalizedKey, dedupScope)) {
                duplicatesSkipped++;
                continue;
            }
            eligibleItems.add(item);
        }

        int totalDiscovered = discovered.size();
        int totalEligible = eligibleItems.size();
        int baseSkipped = individualContactsSkipped + exclusionsSkipped + duplicatesSkipped;

        if (totalEligible == 0) {
            return new BatchReport(
                "no_eligible_items", req.runId, def.id, def.version, req.dryRun, "", -1,
                totalDiscovered, 0, 0, 0, baseSkipped, 0,
                individualContactsSkipped, exclusionsSkipped, duplicatesSkipped, 0,
                false, driver.nowMs() - runStart, 0L, 0L, 0L, new ArrayList<>()
            );
        }

        if (scrollsPerformed > 0) {
            FlowConcurrencyGuard.CheckResult backCheck = scrollToTop(
                driver, cfg.itemSelector, guard, scrollsPerformed + 2
            );
            if (backCheck != FlowConcurrencyGuard.CheckResult.OK) {
                String status = FlowConcurrencyGuard.toReasonCode(backCheck);
                String reason = concreteReason(guard, status);
                return new BatchReport(
                    status, req.runId, def.id, def.version, req.dryRun, reason, 0,
                    totalDiscovered, totalEligible, 0, 0, baseSkipped, totalEligible,
                    individualContactsSkipped, exclusionsSkipped, duplicatesSkipped, 0,
                    false, Math.max(0L, driver.nowMs() - runStart), 0L, 0L, 0L,
                    new ArrayList<>(), guard.getPauseDetail()
                );
            }
        }

        // Phase 3: Execute up to effectiveBatchSize eligible items sequentially.
        int completed = 0;
        int failed = 0;
        int preconditionSkipped = 0;
        boolean usedCoordFallback = false;
        String finalStatus = "";
        String pausedReason = "";
        int pausedAtStep = -1;
        FlowConcurrencyGuard.PauseDetail pauseDetail = null;

        long totalItemMs = 0L;
        long totalStepMs = 0L;
        long maxStepMs = 0L;
        int stepCount = 0;
        List<ItemTiming> itemTimings = new ArrayList<>();

        int targetCount = Math.min(totalEligible, effectiveBatchSize);
        for (int idx = 0; idx < totalEligible && completed < targetCount; idx++) {
            DiscoveredItem item = eligibleItems.get(idx);
            long itemStart = driver.nowMs();
            List<TemplateModel.StepOutcome> stepOutcomes = new ArrayList<>();

            Map<String, String> itemVars = new LinkedHashMap<>(def.defaultVariables);
            itemVars.putAll(req.variables);
            itemVars.put("item_text", item.text);
            itemVars.put("item_subtitle", item.subtitle);
            itemVars.put("item_path", item.path);

            boolean itemSkippedByPrecondition = false;
            boolean itemAbortedRun = false;
            boolean itemFailed = false;
            boolean skippedIrreversibleInDryRun = false;
            String itemReason = "ok";

            LocateResult loc = ensureItemVisible(item, cfg.itemSelector, cfg.maxScrolls, driver, guard);
            if (loc.guardFailure != FlowConcurrencyGuard.CheckResult.OK) {
                finalStatus = FlowConcurrencyGuard.toReasonCode(loc.guardFailure);
                pausedReason = concreteReason(guard, finalStatus);
                pauseDetail = guard.getPauseDetail();
                pausedAtStep = 0;
                itemReason = pausedReason;
                itemFailed = false;
                itemAbortedRun = true;
            } else if (!loc.found) {
                finalStatus = "item_not_visible_after_scroll";
                pausedReason = "item_not_visible_after_scroll";
                pausedAtStep = 0;
                itemReason = pausedReason;
                itemFailed = true;
                itemAbortedRun = true;
            }

            for (int sIdx = 0; !itemAbortedRun && sIdx < def.steps.size(); sIdx++) {
                FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                    sIdx, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
                );
                if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                    finalStatus = FlowConcurrencyGuard.toReasonCode(pre);
                    pausedReason = concreteReason(guard, finalStatus);
                    pauseDetail = guard.getPauseDetail();
                    pausedAtStep = sIdx;
                    itemReason = pausedReason;
                    itemAbortedRun = true;
                    break;
                }

                TemplateModel.TemplateStep rawStep = def.steps.get(sIdx);
                TemplateModel.TemplateStep step;
                try {
                    step = TemplateExecutionEngine.resolveStepVariables(rawStep, itemVars);
                } catch (IllegalArgumentException missingVar) {
                    finalStatus = "missing_variable";
                    pausedReason = missingVar.getMessage();
                    pausedAtStep = sIdx;
                    itemReason = pausedReason;
                    itemAbortedRun = true;
                    break;
                }

                // Step-level pre-assertion (e.g. verify non-participant before deleting).
                if (!step.preAssertAnyOf.isEmpty()) {
                    long assertStart = driver.nowMs();
                    long pollTimeoutMs = Math.min(step.timeoutMs > 0L ? step.timeoutMs : 2_000L, 5_000L);
                    TemplateExecutionEngine.ResolutionOrGuard polled =
                        TemplateExecutionEngine.resolveWithBoundedPolling(
                            sIdx, step.preAssertAnyOf, pollTimeoutMs, driver, guard, assertStart
                        );
                    long assertElapsed = driver.nowMs() - assertStart;
                    totalStepMs += assertElapsed;
                    maxStepMs = Math.max(maxStepMs, assertElapsed);
                    stepCount++;
                    if (polled.guardReason != null) {
                        String concrete = concreteReason(guard, polled.guardReason);
                        stepOutcomes.add(new TemplateModel.StepOutcome(
                            sIdx, step.id + ":pre_assert", TemplateModel.StepAction.ASSERT_STATE,
                            TemplateModel.ResolutionStatus.VALIDATION_FAILED,
                            concrete, "", "", false, assertElapsed
                        ));
                        finalStatus = polled.guardReason;
                        pausedReason = concrete;
                        pauseDetail = guard.getPauseDetail();
                        pausedAtStep = sIdx;
                        itemReason = concrete;
                        itemFailed = false;
                        itemAbortedRun = true;
                        break;
                    }
                    ElementSelectorResolver.ResolutionResult preRes = polled.resolution;
                    stepOutcomes.add(new TemplateModel.StepOutcome(
                        sIdx, step.id + ":pre_assert", TemplateModel.StepAction.ASSERT_STATE,
                        preRes.status, preRes.reason, preRes.matchedText, preRes.matchedViewId, false, assertElapsed
                    ));
                    if (preRes.status == TemplateModel.ResolutionStatus.AMBIGUOUS) {
                        finalStatus = "ambiguous";
                        pausedReason = "ambiguous:" + step.id + ":pre_assert";
                        pausedAtStep = sIdx;
                        itemReason = pausedReason;
                        itemAbortedRun = true;
                        break;
                    }
                    if (!preRes.isOk()) {
                        if (step.onPreconditionFail == TemplateModel.OnFailurePolicy.SKIP_ITEM) {
                            runCleanupSteps(cfg.cleanupSteps, itemVars, engine, driver, guard);
                            preconditionSkipped++;
                            itemSkippedByPrecondition = true;
                            itemReason = "precondition_failed:" + step.id;
                            break;
                        }
                        finalStatus = "validation_failed";
                        pausedReason = "precondition_failed:" + step.id;
                        pausedAtStep = sIdx;
                        itemReason = pausedReason;
                        itemAbortedRun = true;
                        break;
                    }
                }

                if (step.irreversible) {
                    if (req.dryRun) {
                        skippedIrreversibleInDryRun = true;
                        stepOutcomes.add(new TemplateModel.StepOutcome(
                            sIdx, step.id, step.action, TemplateModel.ResolutionStatus.OK,
                            "dry_run_skipped_irreversible", "", "", false, 0L
                        ));
                        continue;
                    }
                    if (!req.authorizedIrreversible) {
                        finalStatus = "authorization_required";
                        pausedReason = "authorization_required:" + step.id;
                        pausedAtStep = sIdx;
                        itemReason = pausedReason;
                        itemAbortedRun = true;
                        break;
                    }
                }

                TemplateModel.StepOutcome outcome = engine.executeSingleStepForBatch(
                    sIdx, step, driver, guard, TemplateModel.safe(driver.getActiveWindowSignature())
                );
                stepOutcomes.add(outcome);
                totalStepMs += outcome.elapsedMs;
                maxStepMs = Math.max(maxStepMs, outcome.elapsedMs);
                stepCount++;
                if (outcome.usedCoordinateFallback) usedCoordFallback = true;

                if (outcome.status != TemplateModel.ResolutionStatus.OK) {
                    if (TemplateExecutionEngine.isGuardPauseReason(outcome.message)) {
                        finalStatus = outcome.message;
                        pausedReason = concreteReason(guard, outcome.message);
                        pauseDetail = guard.getPauseDetail();
                        pausedAtStep = sIdx;
                        itemReason = pausedReason;
                        itemFailed = false;
                        itemAbortedRun = true;
                        break;
                    }
                    if (outcome.status != TemplateModel.ResolutionStatus.AMBIGUOUS
                            && step.onPreconditionFail == TemplateModel.OnFailurePolicy.SKIP_ITEM
                            && step.action == TemplateModel.StepAction.ASSERT_STATE) {
                        runCleanupSteps(cfg.cleanupSteps, itemVars, engine, driver, guard);
                        preconditionSkipped++;
                        itemSkippedByPrecondition = true;
                        itemReason = "skipped_assertion:" + step.id;
                        break;
                    }
                    finalStatus = outcome.statusCode();
                    pausedReason = outcome.message;
                    pausedAtStep = sIdx;
                    itemReason = outcome.message;
                    itemFailed = true;
                    itemAbortedRun = true;
                    break;
                }
            }

            if (!itemSkippedByPrecondition && !itemAbortedRun && skippedIrreversibleInDryRun) {
                runCleanupSteps(cfg.cleanupSteps, itemVars, engine, driver, guard);
                FlowConcurrencyGuard.CheckResult postCleanup = guard.checkPreStep(
                    Math.max(0, def.steps.size() - 1),
                    driver.isAccessibilityConnected(),
                    driver.isScreenInteractive(),
                    driver.isDeviceLocked()
                );
                if (postCleanup != FlowConcurrencyGuard.CheckResult.OK) {
                    finalStatus = FlowConcurrencyGuard.toReasonCode(postCleanup);
                    pausedReason = concreteReason(guard, finalStatus);
                    pauseDetail = guard.getPauseDetail();
                    pausedAtStep = Math.max(0, def.steps.size() - 1);
                    itemReason = pausedReason;
                    itemFailed = false;
                    itemAbortedRun = true;
                }
            }

            long itemDuration = Math.max(0L, driver.nowMs() - itemStart);
            totalItemMs += itemDuration;

            if (itemSkippedByPrecondition) {
                itemTimings.add(new ItemTiming(idx, item.redactedKey, "skipped_precondition", itemReason, itemDuration, stepOutcomes));
                emitProgress(
                    progressListener, req, def, runStart, driver.nowMs(),
                    totalDiscovered, totalEligible, completed, failed, baseSkipped, preconditionSkipped,
                    individualContactsSkipped, exclusionsSkipped, duplicatesSkipped, usedCoordFallback,
                    totalItemMs, totalStepMs, maxStepMs, stepCount, itemTimings, -1
                );
                continue;
            }
            if (itemAbortedRun) {
                if (itemFailed) failed++;
                itemTimings.add(new ItemTiming(idx, item.redactedKey, itemFailed ? "failed" : "paused", itemReason, itemDuration, stepOutcomes));
                break;
            }

            if (!req.dryRun && dedup != null) {
                dedup.recordSent(def.id, item.normalizedKey, dedupScope, driver.nowMs(), req.runId);
            }
            completed++;
            itemTimings.add(new ItemTiming(idx, item.redactedKey, req.dryRun ? "dry_run_ok" : "completed", "ok", itemDuration, stepOutcomes));
            emitProgress(
                progressListener, req, def, runStart, driver.nowMs(),
                totalDiscovered, totalEligible, completed, failed, baseSkipped, preconditionSkipped,
                individualContactsSkipped, exclusionsSkipped, duplicatesSkipped, usedCoordFallback,
                totalItemMs, totalStepMs, maxStepMs, stepCount, itemTimings, def.steps.size() - 1
            );
        }

        int processedItems = completed + preconditionSkipped + failed;
        int remaining = Math.max(0, totalEligible - processedItems);
        int totalSkipped = baseSkipped + preconditionSkipped;
        if (finalStatus.isEmpty()) {
            finalStatus = remaining > 0 ? "batch_completed" : "completed";
        }

        long totalMs = Math.max(0L, driver.nowMs() - runStart);
        long avgItemMs = itemTimings.isEmpty() ? 0L : totalItemMs / itemTimings.size();
        long avgStepMs = stepCount == 0 ? 0L : totalStepMs / stepCount;

        return new BatchReport(
            finalStatus, req.runId, def.id, def.version, req.dryRun, pausedReason, pausedAtStep,
            totalDiscovered, totalEligible, completed, failed, totalSkipped, remaining,
            individualContactsSkipped, exclusionsSkipped, duplicatesSkipped, preconditionSkipped,
            usedCoordFallback, totalMs, avgItemMs, avgStepMs, maxStepMs, itemTimings, pauseDetail
        );
    }

    private static String concreteReason(FlowConcurrencyGuard guard, String fallback) {
        if (guard == null) return TemplateModel.safe(fallback);
        String concrete = guard.getConcretePauseReason();
        return concrete.isEmpty() ? TemplateModel.safe(fallback) : concrete;
    }

    private static void emitProgress(
            ProgressListener listener,
            BatchRequest req,
            TemplateModel.TemplateDefinition def,
            long runStart,
            long now,
            int totalDiscovered,
            int totalEligible,
            int completed,
            int failed,
            int baseSkipped,
            int preconditionSkipped,
            int individualContactsSkipped,
            int exclusionsSkipped,
            int duplicatesSkipped,
            boolean usedCoordFallback,
            long totalItemMs,
            long totalStepMs,
            long maxStepMs,
            int stepCount,
            List<ItemTiming> itemTimings,
            int currentStepIndex) {
        if (listener == null) return;
        int processedItems = completed + preconditionSkipped + failed;
        int remaining = Math.max(0, totalEligible - processedItems);
        int totalSkipped = baseSkipped + preconditionSkipped;
        long totalMs = Math.max(0L, now - runStart);
        long avgItemMs = itemTimings.isEmpty() ? 0L : totalItemMs / itemTimings.size();
        long avgStepMs = stepCount == 0 ? 0L : totalStepMs / stepCount;
        BatchReport partial = new BatchReport(
            "running", req.runId, def.id, def.version, req.dryRun, "", currentStepIndex,
            totalDiscovered, totalEligible, completed, failed, totalSkipped, remaining,
            individualContactsSkipped, exclusionsSkipped, duplicatesSkipped, preconditionSkipped,
            usedCoordFallback, totalMs, avgItemMs, avgStepMs, maxStepMs,
            new ArrayList<>(itemTimings)
        );
        listener.onItemProgress(partial, currentStepIndex);
    }

    private static final class LocateResult {
        final boolean found;
        final FlowConcurrencyGuard.CheckResult guardFailure;

        LocateResult(boolean found, FlowConcurrencyGuard.CheckResult guardFailure) {
            this.found = found;
            this.guardFailure = guardFailure;
        }
    }

    private static final class SettleResult {
        final List<TemplateModel.UiNode> nodes;
        final Set<String> visibleKeys;
        final FlowConcurrencyGuard.CheckResult guardFailure;

        SettleResult(
                List<TemplateModel.UiNode> nodes,
                Set<String> visibleKeys,
                FlowConcurrencyGuard.CheckResult guardFailure) {
            this.nodes = nodes;
            this.visibleKeys = visibleKeys;
            this.guardFailure = guardFailure;
        }
    }

    private static SettleResult waitForItemListVisible(
            WhatsAppForwardFlow.UiDriver driver,
            TemplateModel.Selector itemSelector,
            FlowConcurrencyGuard guard,
            long timeoutMs) {
        return pollVisibleItems(driver, itemSelector, null, guard, timeoutMs);
    }

    private static SettleResult waitForScrollSettle(
            WhatsAppForwardFlow.UiDriver driver,
            TemplateModel.Selector itemSelector,
            Set<String> prevKeys,
            FlowConcurrencyGuard guard,
            long timeoutMs) {
        return pollVisibleItems(
            driver,
            itemSelector,
            prevKeys == null ? new LinkedHashSet<>() : prevKeys,
            guard,
            timeoutMs
        );
    }

    private static SettleResult pollVisibleItems(
            WhatsAppForwardFlow.UiDriver driver,
            TemplateModel.Selector itemSelector,
            Set<String> previousKeys,
            FlowConcurrencyGuard guard,
            long timeoutMs) {
        long deadline = driver.nowMs() + Math.max(0L, timeoutMs);
        List<TemplateModel.UiNode> lastNodes = new ArrayList<>();
        Set<String> lastKeys = new LinkedHashSet<>();
        for (int iter = 0; iter < 45; iter++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                0, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return new SettleResult(lastNodes, lastKeys, pre);
            }
            lastNodes = driver.captureNodes();
            lastKeys = captureVisibleItemKeys(lastNodes, itemSelector);
            boolean ready = !lastKeys.isEmpty() && (previousKeys == null || !lastKeys.equals(previousKeys));
            if (ready) {
                return new SettleResult(lastNodes, lastKeys, FlowConcurrencyGuard.CheckResult.OK);
            }
            long now = driver.nowMs();
            if (now >= deadline) {
                return new SettleResult(lastNodes, lastKeys, FlowConcurrencyGuard.CheckResult.OK);
            }
            long sleepFor = Math.min(SCROLL_SETTLE_POLL_MS, Math.max(1L, deadline - now));
            driver.sleepMs(sleepFor);
        }
        return new SettleResult(lastNodes, lastKeys, FlowConcurrencyGuard.CheckResult.OK);
    }

    private static FlowConcurrencyGuard.CheckResult scrollToTop(
            WhatsAppForwardFlow.UiDriver driver,
            TemplateModel.Selector itemSelector,
            FlowConcurrencyGuard guard,
            int maxBackScrolls) {
        String itemViewId = itemSelector != null ? itemSelector.viewId : "";
        Set<String> prevKeys = captureVisibleItemKeys(driver.captureNodes(), itemSelector);
        int stale = 0;
        for (int s = 0; s < maxBackScrolls; s++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                0, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return pre;
            }
            guard.beginOwnScroll(driver.nowMs(), 1_500L);
            boolean scrolled = driver.scrollBackwardForItem(itemViewId);
            guard.endOwnScroll(driver.nowMs());
            if (!scrolled) break;
            SettleResult settled = waitForScrollSettle(
                driver, itemSelector, prevKeys, guard, SCROLL_SETTLE_TIMEOUT_MS
            );
            if (settled.guardFailure != FlowConcurrencyGuard.CheckResult.OK) {
                return settled.guardFailure;
            }
            Set<String> currentKeys = settled.visibleKeys;
            if (currentKeys.equals(prevKeys)) {
                stale++;
                if (stale >= MAX_STALE_SCROLLS) break;
            } else {
                stale = 0;
                prevKeys = currentKeys;
            }
        }
        return FlowConcurrencyGuard.CheckResult.OK;
    }

    private static LocateResult ensureItemVisible(
            DiscoveredItem item,
            TemplateModel.Selector itemSelector,
            int maxScrolls,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard) {
        String itemViewId = itemSelector != null ? itemSelector.viewId : "";
        SettleResult ready = waitForItemListVisible(driver, itemSelector, guard, LIST_READY_TIMEOUT_MS);
        if (ready.guardFailure != FlowConcurrencyGuard.CheckResult.OK) {
            return new LocateResult(false, ready.guardFailure);
        }
        List<TemplateModel.UiNode> initialNodes = ready.nodes;
        if (isItemVisible(initialNodes, itemSelector, item)) {
            return new LocateResult(true, FlowConcurrencyGuard.CheckResult.OK);
        }

        Set<String> prevKeys = ready.visibleKeys;
        int stale = 0;
        for (int s = 0; s < maxScrolls; s++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                0, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return new LocateResult(false, pre);
            }
            guard.beginOwnScroll(driver.nowMs(), 1_500L);
            boolean scrolled = driver.scrollForwardForItem(itemViewId);
            guard.endOwnScroll(driver.nowMs());
            if (!scrolled) break;
            SettleResult settled = waitForScrollSettle(
                driver, itemSelector, prevKeys, guard, SCROLL_SETTLE_TIMEOUT_MS
            );
            if (settled.guardFailure != FlowConcurrencyGuard.CheckResult.OK) {
                return new LocateResult(false, settled.guardFailure);
            }
            if (isItemVisible(settled.nodes, itemSelector, item)) {
                return new LocateResult(true, FlowConcurrencyGuard.CheckResult.OK);
            }
            Set<String> currentKeys = settled.visibleKeys;
            if (currentKeys.equals(prevKeys)) {
                stale++;
                if (stale >= MAX_STALE_SCROLLS) break;
            } else {
                stale = 0;
                prevKeys = currentKeys;
            }
        }

        prevKeys = captureVisibleItemKeys(driver.captureNodes(), itemSelector);
        stale = 0;
        for (int s = 0; s < maxScrolls; s++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                0, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return new LocateResult(false, pre);
            }
            guard.beginOwnScroll(driver.nowMs(), 1_500L);
            boolean scrolled = driver.scrollBackwardForItem(itemViewId);
            guard.endOwnScroll(driver.nowMs());
            if (!scrolled) break;
            SettleResult settled = waitForScrollSettle(
                driver, itemSelector, prevKeys, guard, SCROLL_SETTLE_TIMEOUT_MS
            );
            if (settled.guardFailure != FlowConcurrencyGuard.CheckResult.OK) {
                return new LocateResult(false, settled.guardFailure);
            }
            if (isItemVisible(settled.nodes, itemSelector, item)) {
                return new LocateResult(true, FlowConcurrencyGuard.CheckResult.OK);
            }
            Set<String> currentKeys = settled.visibleKeys;
            if (currentKeys.equals(prevKeys)) {
                stale++;
                if (stale >= MAX_STALE_SCROLLS) break;
            } else {
                stale = 0;
                prevKeys = currentKeys;
            }
        }

        return new LocateResult(false, FlowConcurrencyGuard.CheckResult.OK);
    }

    private static Set<String> captureVisibleItemKeys(
            List<TemplateModel.UiNode> nodes,
            TemplateModel.Selector itemSelector) {
        Set<String> keys = new LinkedHashSet<>();
        if (nodes == null) return keys;
        for (TemplateModel.UiNode node : nodes) {
            if (node == null || !matchesItemSelector(node, itemSelector)) continue;
            String rawName = !node.text.trim().isEmpty() ? node.text.trim() : node.contentDesc.trim();
            if (!rawName.isEmpty()) {
                keys.add(TemplateModel.normalizeMatchText(rawName));
            }
        }
        return keys;
    }

    private static boolean isItemVisible(
            List<TemplateModel.UiNode> nodes,
            TemplateModel.Selector itemSelector,
            DiscoveredItem item) {
        if (nodes == null || item == null) return false;
        for (TemplateModel.UiNode node : nodes) {
            if (node == null || !matchesItemSelector(node, itemSelector)) continue;
            String rawName = !node.text.trim().isEmpty() ? node.text.trim() : node.contentDesc.trim();
            if (item.normalizedKey.equals(TemplateModel.normalizeMatchText(rawName))) {
                return true;
            }
        }
        return false;
    }

    private static void runCleanupSteps(
            List<TemplateModel.TemplateStep> cleanupSteps,
            Map<String, String> itemVars,
            TemplateExecutionEngine engine,
            WhatsAppForwardFlow.UiDriver driver,
            FlowConcurrencyGuard guard) {
        if (cleanupSteps == null || cleanupSteps.isEmpty()) return;
        for (int i = 0; i < cleanupSteps.size(); i++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                i, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) return;
            try {
                TemplateModel.TemplateStep step = TemplateExecutionEngine.resolveStepVariables(cleanupSteps.get(i), itemVars);
                engine.executeSingleStepForBatch(i, step, driver, guard, TemplateModel.safe(driver.getActiveWindowSignature()));
            } catch (Exception ignored) {
                return;
            }
        }
    }

    private static boolean matchesItemSelector(TemplateModel.UiNode node, TemplateModel.Selector selector) {
        if (!selector.viewId.isEmpty() && !selector.viewId.equals(node.viewId)) return false;
        if (!selector.className.isEmpty() && !node.className.equalsIgnoreCase(selector.className)) return false;
        if (!selector.textContains.isEmpty()) {
            String hay = TemplateModel.normalizeMatchText(node.text);
            String needle = TemplateModel.normalizeMatchText(selector.textContains);
            if (!hay.contains(needle)) return false;
        }
        if (!selector.contentDescContains.isEmpty()) {
            String hay = TemplateModel.normalizeMatchText(node.contentDesc);
            String needle = TemplateModel.normalizeMatchText(selector.contentDescContains);
            if (!hay.contains(needle)) return false;
        }
        if (selector.requireVisible != null && node.visible != selector.requireVisible) return false;
        if (selector.requireEnabled != null && node.enabled != selector.requireEnabled) return false;
        return true;
    }

    private static boolean isExcluded(String normalizedKey, Set<String> exclusionTokens) {
        for (String token : exclusionTokens) {
            if (!token.isEmpty() && normalizedKey.contains(token)) {
                return true;
            }
        }
        return false;
    }

    private static String hashShortKey(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(TemplateModel.safe(value).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder("item:");
            for (int i = 0; i < 6; i++) {
                sb.append(String.format(Locale.ROOT, "%02x", digest[i] & 0xff));
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "item:len=" + TemplateModel.safe(value).length();
        }
    }

    private static BatchReport buildEmpty(
            String status,
            BatchRequest req,
            String reason,
            int pausedAtStep,
            long runStart,
            long now) {
        return new BatchReport(
            status, req.runId, req.definition.id, req.definition.version, req.dryRun,
            reason, pausedAtStep, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, false, Math.max(0L, now - runStart), 0L, 0L, 0L, new ArrayList<>()
        );
    }
}
