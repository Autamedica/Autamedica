package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Pure-Java multi-app chain orchestrator (#1102).
 *
 * Executes an ordered sequence of declarative or batch templates across multiple
 * Android packages (e.g. AutaMedica -> WhatsApp -> LinkedIn -> YouTube) with:
 * - Zero AI reasoning between steps (aiReasoningsUsed: 0).
 * - Controlled OPEN_APP transitions updating FlowConcurrencyGuard.updateExpectedPackage().
 * - Variable extraction & forwarding across phases via inputBindings / exportVariables.
 * - Mandatory per-phase authorization gate that pauses and saves a resumable checkpoint
 *   before any send/publish phase unless explicitly authorized by exact phaseId.
 * - Live per-phase progress callbacks, denominator, and step/phase timing telemetry.
 * - Zero raw PII in any checkpoint report or timing entry.
 */
final class TemplateChainExecutor {
    private static final int MAX_CHECKPOINTS = 20;

    interface PhaseProgressListener {
        void onPhaseProgress(ChainReport report, int phaseIndex);
    }

    static final class PhaseTiming {
        final int phaseIndex;
        final String phaseId;
        final String templateId;
        final String targetPackage;
        final String status;
        final String reason;
        final long durationMs;
        final int stepCount;
        final int aiReasoningsUsed;

        PhaseTiming(
                int phaseIndex,
                String phaseId,
                String templateId,
                String targetPackage,
                String status,
                String reason,
                long durationMs,
                int stepCount,
                int aiReasoningsUsed) {
            this.phaseIndex = phaseIndex;
            this.phaseId = TemplateModel.safe(phaseId);
            this.templateId = TemplateModel.safe(templateId);
            this.targetPackage = TemplateModel.safe(targetPackage);
            this.status = TemplateModel.safe(status);
            this.reason = TemplateModel.safe(reason);
            this.durationMs = Math.max(0L, durationMs);
            this.stepCount = Math.max(0, stepCount);
            this.aiReasoningsUsed = Math.max(0, aiReasoningsUsed);
        }

        String toJson() {
            return "{\"phaseIndex\":" + phaseIndex
                + ",\"phaseId\":" + TemplateModel.JsonUtil.quote(phaseId)
                + ",\"templateId\":" + TemplateModel.JsonUtil.quote(templateId)
                + ",\"targetPackage\":" + TemplateModel.JsonUtil.quote(targetPackage)
                + ",\"status\":" + TemplateModel.JsonUtil.quote(status)
                + ",\"reason\":" + TemplateModel.JsonUtil.quote(reason)
                + ",\"durationMs\":" + durationMs
                + ",\"stepCount\":" + stepCount
                + ",\"aiReasoningsUsed\":" + aiReasoningsUsed
                + "}";
        }
    }

    static final class ChainReport {
        final String chainRunId;
        final String chainId;
        final String chainVersion;
        final String status;
        final boolean resumable;
        final int pendingPhaseIndex;
        final String pendingPhaseId;
        final String pausedReason;
        final int totalPhases;
        final int completedPhases;
        final int pausedPhases;
        final int failedPhases;
        final int remainingPhases;
        final boolean usedCoordinateFallback;
        final long totalMs;
        final long avgPhaseMs;
        final long maxPhaseMs;
        final int aiReasoningsUsed;
        final List<PhaseTiming> phases;
        final FlowConcurrencyGuard.PauseDetail pauseDetail;

        ChainReport(
                String chainRunId,
                String chainId,
                String chainVersion,
                String status,
                boolean resumable,
                int pendingPhaseIndex,
                String pendingPhaseId,
                String pausedReason,
                int totalPhases,
                int completedPhases,
                int pausedPhases,
                int failedPhases,
                int remainingPhases,
                boolean usedCoordinateFallback,
                long totalMs,
                long avgPhaseMs,
                long maxPhaseMs,
                int aiReasoningsUsed,
                List<PhaseTiming> phases) {
            this(
                chainRunId, chainId, chainVersion, status, resumable,
                pendingPhaseIndex, pendingPhaseId, pausedReason,
                totalPhases, completedPhases, pausedPhases, failedPhases, remainingPhases,
                usedCoordinateFallback, totalMs, avgPhaseMs, maxPhaseMs, aiReasoningsUsed, phases, null
            );
        }

        ChainReport(
                String chainRunId,
                String chainId,
                String chainVersion,
                String status,
                boolean resumable,
                int pendingPhaseIndex,
                String pendingPhaseId,
                String pausedReason,
                int totalPhases,
                int completedPhases,
                int pausedPhases,
                int failedPhases,
                int remainingPhases,
                boolean usedCoordinateFallback,
                long totalMs,
                long avgPhaseMs,
                long maxPhaseMs,
                int aiReasoningsUsed,
                List<PhaseTiming> phases,
                FlowConcurrencyGuard.PauseDetail pauseDetail) {
            this.chainRunId = TemplateModel.safe(chainRunId);
            this.chainId = TemplateModel.safe(chainId);
            this.chainVersion = TemplateModel.safe(chainVersion);
            this.status = TemplateModel.safe(status);
            this.resumable = resumable;
            this.pendingPhaseIndex = pendingPhaseIndex;
            this.pendingPhaseId = TemplateModel.safe(pendingPhaseId);
            this.pausedReason = TemplateModel.safe(pausedReason);
            this.totalPhases = totalPhases;
            this.completedPhases = completedPhases;
            this.pausedPhases = pausedPhases;
            this.failedPhases = failedPhases;
            this.remainingPhases = remainingPhases;
            this.usedCoordinateFallback = usedCoordinateFallback;
            this.totalMs = Math.max(0L, totalMs);
            this.avgPhaseMs = Math.max(0L, avgPhaseMs);
            this.maxPhaseMs = Math.max(0L, maxPhaseMs);
            this.aiReasoningsUsed = Math.max(0, aiReasoningsUsed);
            this.phases = phases == null ? new ArrayList<>() : phases;
            this.pauseDetail = pauseDetail;
        }

        String toJson() {
            StringBuilder phasesJson = new StringBuilder("[");
            for (int i = 0; i < phases.size(); i++) {
                if (i > 0) phasesJson.append(',');
                phasesJson.append(phases.get(i).toJson());
            }
            phasesJson.append(']');
            String detailField = (pauseDetail != null && !"completed".equals(status))
                ? ",\"pauseDetail\":" + pauseDetail.toJson()
                : "";
            return "{\"ok\":" + "completed".equals(status)
                + ",\"chainRunId\":" + TemplateModel.JsonUtil.quote(chainRunId)
                + ",\"chainId\":" + TemplateModel.JsonUtil.quote(chainId)
                + ",\"chainVersion\":" + TemplateModel.JsonUtil.quote(chainVersion)
                + ",\"status\":" + TemplateModel.JsonUtil.quote(status)
                + ",\"resumable\":" + resumable
                + ",\"pendingPhaseIndex\":" + pendingPhaseIndex
                + ",\"pendingPhaseId\":" + TemplateModel.JsonUtil.quote(pendingPhaseId)
                + ",\"pausedReason\":" + TemplateModel.JsonUtil.quote(pausedReason)
                + detailField
                + ",\"aiReasoningsUsed\":" + aiReasoningsUsed
                + ",\"denominator\":{\"totalPhases\":" + totalPhases
                + ",\"completedPhases\":" + completedPhases
                + ",\"pausedPhases\":" + pausedPhases
                + ",\"failedPhases\":" + failedPhases
                + ",\"remainingPhases\":" + remainingPhases + "}"
                + ",\"usedCoordinateFallback\":" + usedCoordinateFallback
                + ",\"timings\":{\"totalMs\":" + totalMs
                + ",\"avgPhaseMs\":" + avgPhaseMs
                + ",\"maxPhaseMs\":" + maxPhaseMs
                + ",\"phases\":" + phasesJson + "}"
                + "}";
        }
    }

    static final class ChainCheckpoint {
        final String chainRunId;
        final TemplateModel.ChainDefinition chain;
        final int nextPhaseIndex;
        final Map<String, String> contextVariables;
        final Set<String> authorizedPhases;
        final boolean authorizedIrreversible;
        final boolean dryRun;
        final int completedPhases;
        final List<PhaseTiming> phaseTimings;
        final long accumulatedMs;
        final boolean usedCoordinateFallback;

        ChainCheckpoint(
                String chainRunId,
                TemplateModel.ChainDefinition chain,
                int nextPhaseIndex,
                Map<String, String> contextVariables,
                Set<String> authorizedPhases,
                boolean authorizedIrreversible,
                boolean dryRun,
                int completedPhases,
                List<PhaseTiming> phaseTimings,
                long accumulatedMs,
                boolean usedCoordinateFallback) {
            this.chainRunId = chainRunId;
            this.chain = chain;
            this.nextPhaseIndex = nextPhaseIndex;
            this.contextVariables = new LinkedHashMap<>(contextVariables);
            this.authorizedPhases = new LinkedHashSet<>(authorizedPhases);
            this.authorizedIrreversible = authorizedIrreversible;
            this.dryRun = dryRun;
            this.completedPhases = completedPhases;
            this.phaseTimings = new ArrayList<>(phaseTimings);
            this.accumulatedMs = accumulatedMs;
            this.usedCoordinateFallback = usedCoordinateFallback;
        }
    }

    private final Map<String, ChainCheckpoint> checkpoints = new LinkedHashMap<>();
    private final Object checkpointLock = new Object();

    ChainCheckpoint getCheckpoint(String chainRunId) {
        synchronized (checkpointLock) {
            return checkpoints.get(TemplateModel.safe(chainRunId).trim());
        }
    }

    private void saveCheckpoint(ChainCheckpoint cp) {
        synchronized (checkpointLock) {
            checkpoints.remove(cp.chainRunId);
            checkpoints.put(cp.chainRunId, cp);
            while (checkpoints.size() > MAX_CHECKPOINTS) {
                String oldest = checkpoints.keySet().iterator().next();
                checkpoints.remove(oldest);
            }
        }
    }

    private void clearCheckpoint(String chainRunId) {
        synchronized (checkpointLock) {
            checkpoints.remove(TemplateModel.safe(chainRunId).trim());
        }
    }

    ChainReport executeChain(
            String chainRunId,
            TemplateModel.ChainDefinition chain,
            RuntimeTemplateRegistry registry,
            Set<String> authorizedPhases,
            boolean authorizedIrreversible,
            boolean dryRun,
            TemplateExecutionEngine engine,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard,
            PhaseProgressListener progressListener) {
        if (chain == null || chain.phases.isEmpty()) {
            return new ChainReport(
                chainRunId,
                chain == null ? "" : chain.id,
                chain == null ? "" : chain.version,
                "invalid_chain",
                false, -1, "", "phases_required",
                0, 0, 0, 0, 0, false, 0L, 0L, 0L, 0, new ArrayList<>()
            );
        }
        Map<String, String> ctxVars = new LinkedHashMap<>(chain.initialVariables);
        Set<String> authSet = authorizedPhases == null
            ? new LinkedHashSet<>()
            : new LinkedHashSet<>(authorizedPhases);
        return executeFromIndex(
            chainRunId, chain, 0, ctxVars, authSet, authorizedIrreversible, dryRun,
            0, new ArrayList<>(), 0L, false,
            registry, engine, driver, dedup, guard, progressListener
        );
    }

    ChainReport resumeChain(
            String chainRunId,
            Set<String> additionalAuthorizedPhases,
            Map<String, String> extraVariables,
            RuntimeTemplateRegistry registry,
            TemplateExecutionEngine engine,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard,
            PhaseProgressListener progressListener) {
        ChainCheckpoint cp = getCheckpoint(chainRunId);
        if (cp == null) {
            return new ChainReport(
                chainRunId, "", "", "checkpoint_not_found",
                false, -1, "", "checkpoint_not_found",
                0, 0, 0, 0, 0, false, 0L, 0L, 0L, 0, new ArrayList<>()
            );
        }
        Set<String> mergedAuth = new LinkedHashSet<>(cp.authorizedPhases);
        if (additionalAuthorizedPhases != null) {
            mergedAuth.addAll(additionalAuthorizedPhases);
        }
        Map<String, String> mergedVars = new LinkedHashMap<>(cp.contextVariables);
        if (extraVariables != null) {
            mergedVars.putAll(extraVariables);
        }
        return executeFromIndex(
            cp.chainRunId, cp.chain, cp.nextPhaseIndex, mergedVars, mergedAuth,
            cp.authorizedIrreversible, cp.dryRun, cp.completedPhases,
            new ArrayList<>(cp.phaseTimings), cp.accumulatedMs, cp.usedCoordinateFallback,
            registry, engine, driver, dedup, guard, progressListener
        );
    }

    private ChainReport executeFromIndex(
            String chainRunId,
            TemplateModel.ChainDefinition chain,
            int startIndex,
            Map<String, String> contextVars,
            Set<String> authorizedPhases,
            boolean authorizedIrreversible,
            boolean dryRun,
            int initialCompleted,
            List<PhaseTiming> phaseTimings,
            long accumulatedMs,
            boolean initialCoordFallback,
            RuntimeTemplateRegistry registry,
            TemplateExecutionEngine engine,
            WhatsAppForwardFlow.UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard,
            PhaseProgressListener progressListener) {
        long segmentStart = driver.nowMs();
        int totalPhases = chain.phases.size();
        int completedPhases = initialCompleted;
        int pausedPhases = 0;
        int failedPhases = 0;
        boolean usedCoordFallback = initialCoordFallback;
        String finalStatus = "completed";
        String pausedReason = "";
        int pendingPhaseIndex = -1;
        String pendingPhaseId = "";
        boolean resumable = false;
        FlowConcurrencyGuard.PauseDetail pauseDetail = null;

        String initialPkg = TemplateModel.safe(driver.getActivePackage());
        guard.startMonitoring(initialPkg);

        for (int pIdx = startIndex; pIdx < totalPhases; pIdx++) {
            TemplateModel.ChainPhase phase = chain.phases.get(pIdx);
            long phaseStart = driver.nowMs();

            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                pIdx, driver.isAccessibilityConnected(), driver.isScreenInteractive(), driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                finalStatus = FlowConcurrencyGuard.toReasonCode(pre);
                String concrete = guard.getConcretePauseReason();
                pausedReason = concrete.isEmpty() ? finalStatus : concrete;
                pauseDetail = guard.getPauseDetail();
                pendingPhaseIndex = pIdx;
                pendingPhaseId = phase.phaseId;
                pausedPhases = 1;
                resumable = true;
                saveCheckpoint(new ChainCheckpoint(
                    chainRunId, chain, pIdx, contextVars, authorizedPhases,
                    authorizedIrreversible, dryRun, completedPhases, phaseTimings,
                    accumulatedMs + Math.max(0L, driver.nowMs() - segmentStart), usedCoordFallback
                ));
                break;
            }

            // Fail-closed explicit authorization gate per send/publish phase.
            if (phase.requiresExplicitAuthorization && !authorizedPhases.contains(phase.phaseId)) {
                finalStatus = "awaiting_phase_authorization";
                pausedReason = "authorization_required:" + phase.phaseId;
                pendingPhaseIndex = pIdx;
                pendingPhaseId = phase.phaseId;
                pausedPhases = 1;
                resumable = true;
                saveCheckpoint(new ChainCheckpoint(
                    chainRunId, chain, pIdx, contextVars, authorizedPhases,
                    authorizedIrreversible, dryRun, completedPhases, phaseTimings,
                    accumulatedMs + Math.max(0L, driver.nowMs() - segmentStart), usedCoordFallback
                ));
                break;
            }

            // Controlled multi-app launch transition.
            String targetPkg = phase.openPackage;
            if (!targetPkg.isEmpty()) {
                if (!targetPkg.equals(TemplateModel.safe(driver.getActivePackage()))) {
                    guard.beginOwnAction(driver.nowMs(), Math.max(1_000L, phase.launchTimeoutMs));
                    boolean opened = driver.openApp(targetPkg);
                    if (!opened) {
                        guard.endOwnAction(driver.nowMs());
                        String reason = "app_launch_failed:" + targetPkg;
                        phaseTimings.add(new PhaseTiming(
                            pIdx, phase.phaseId, phase.templateId, targetPkg,
                            "failed", reason, driver.nowMs() - phaseStart, 0, 0
                        ));
                        finalStatus = "app_launch_failed";
                        pausedReason = reason;
                        pendingPhaseIndex = pIdx;
                        pendingPhaseId = phase.phaseId;
                        failedPhases = 1;
                        resumable = false;
                        clearCheckpoint(chainRunId);
                        break;
                    }
                    guard.updateExpectedPackage(targetPkg);
                    long deadline = driver.nowMs() + phase.launchTimeoutMs;
                    while (!targetPkg.equals(TemplateModel.safe(driver.getActivePackage()))) {
                        if (driver.nowMs() >= deadline) {
                            guard.endOwnAction(driver.nowMs());
                            String reason = "app_launch_timeout:" + targetPkg;
                            phaseTimings.add(new PhaseTiming(
                                pIdx, phase.phaseId, phase.templateId, targetPkg,
                                "failed", reason, driver.nowMs() - phaseStart, 0, 0
                            ));
                            finalStatus = "app_launch_timeout";
                            pausedReason = reason;
                            pendingPhaseIndex = pIdx;
                            pendingPhaseId = phase.phaseId;
                            failedPhases = 1;
                            resumable = false;
                            clearCheckpoint(chainRunId);
                            break;
                        }
                        driver.sleepMs(TemplateExecutionEngine.POLL_INTERVAL_MS);
                    }
                    guard.endOwnAction(driver.nowMs());
                    if (failedPhases > 0) break;
                } else {
                    guard.updateExpectedPackage(targetPkg);
                }
            }

            TemplateModel.TemplateDefinition def = phase.inlineDefinition != null
                ? phase.inlineDefinition
                : (registry != null ? registry.get(phase.templateId) : null);
            if (def == null) {
                String reason = "template_not_found:" + phase.templateId;
                phaseTimings.add(new PhaseTiming(
                    pIdx, phase.phaseId, phase.templateId, targetPkg,
                    "failed", reason, driver.nowMs() - phaseStart, 0, 0
                ));
                finalStatus = "template_not_found";
                pausedReason = reason;
                pendingPhaseIndex = pIdx;
                pendingPhaseId = phase.phaseId;
                failedPhases = 1;
                resumable = false;
                clearCheckpoint(chainRunId);
                break;
            }
            if (targetPkg.isEmpty()) {
                targetPkg = def.expectedPackage;
            }

            Map<String, String> phaseVars = new LinkedHashMap<>(def.defaultVariables);
            phaseVars.putAll(contextVars);
            for (Map.Entry<String, String> binding : phase.inputBindings.entrySet()) {
                try {
                    phaseVars.put(binding.getKey(), TemplateExecutionEngine.interpolate(binding.getValue(), contextVars));
                } catch (IllegalArgumentException missingVar) {
                    String reason = missingVar.getMessage();
                    phaseTimings.add(new PhaseTiming(
                        pIdx, phase.phaseId, def.id, targetPkg,
                        "failed", reason, driver.nowMs() - phaseStart, 0, 0
                    ));
                    finalStatus = "missing_variable";
                    pausedReason = reason;
                    pendingPhaseIndex = pIdx;
                    pendingPhaseId = phase.phaseId;
                    failedPhases = 1;
                    resumable = false;
                    clearCheckpoint(chainRunId);
                    break;
                }
            }
            if (failedPhases > 0) break;

            boolean phaseAuth = authorizedIrreversible || authorizedPhases.contains(phase.phaseId);
            String phaseStatus;
            String phaseReason;
            int stepCount;
            boolean phaseCoordFallback = false;
            Map<String, String> phaseOutputs = Collections.emptyMap();
            FlowConcurrencyGuard.PauseDetail batchPauseDetail = null;

            if (def.isBatchMode()) {
                TemplateBatchExecutor.BatchRequest bReq = new TemplateBatchExecutor.BatchRequest(
                    chainRunId + "-p" + pIdx, def, phaseVars, phase.batchSizeOverride,
                    phase.extraExclusions, phaseAuth, dryRun
                );
                TemplateBatchExecutor.BatchReport bRep = TemplateBatchExecutor.execute(
                    bReq, engine, driver, dedup, guard, null
                );
                phaseStatus = bRep.status;
                phaseReason = bRep.pausedReason;
                stepCount = bRep.items.size();
                phaseCoordFallback = bRep.usedCoordinateFallback;
                batchPauseDetail = bRep.pauseDetail;
            } else {
                TemplateExecutionEngine.PhaseRunOutcome outcome = engine.executeTemplateStepsForChain(
                    def, phaseVars, driver, guard, phaseAuth, targetPkg
                );
                phaseStatus = outcome.status;
                phaseReason = outcome.pausedReason;
                stepCount = outcome.executedSteps;
                phaseCoordFallback = outcome.usedCoordinateFallback;
                phaseOutputs = outcome.extractedVariables;
            }

            if (phaseCoordFallback) usedCoordFallback = true;
            long phaseDuration = Math.max(0L, driver.nowMs() - phaseStart);
            boolean phaseOk = "completed".equals(phaseStatus)
                || "batch_completed".equals(phaseStatus)
                || "no_eligible_items".equals(phaseStatus);

            if (!phaseOk) {
                phaseTimings.add(new PhaseTiming(
                    pIdx, phase.phaseId, def.id, targetPkg,
                    phaseStatus, phaseReason, phaseDuration, stepCount, 0
                ));
                finalStatus = phaseStatus;
                String concrete = guard.getConcretePauseReason();
                pausedReason = !phaseReason.isEmpty()
                    ? phaseReason
                    : (concrete.isEmpty() ? phaseStatus : concrete);
                pauseDetail = batchPauseDetail != null ? batchPauseDetail : guard.getPauseDetail();
                pendingPhaseIndex = pIdx;
                pendingPhaseId = phase.phaseId;
                if ("paused_user_interaction".equals(phaseStatus)
                        || "stopped_by_user_or_bridge".equals(phaseStatus)
                        || "screen_locked_or_off".equals(phaseStatus)
                        || "authorization_required".equals(phaseStatus)) {
                    pausedPhases = 1;
                    resumable = true;
                    saveCheckpoint(new ChainCheckpoint(
                        chainRunId, chain, pIdx, contextVars, authorizedPhases,
                        authorizedIrreversible, dryRun, completedPhases, phaseTimings,
                        accumulatedMs + Math.max(0L, driver.nowMs() - segmentStart), usedCoordFallback
                    ));
                } else {
                    failedPhases = 1;
                    resumable = false;
                    clearCheckpoint(chainRunId);
                }
                break;
            }

            for (String exportKey : phase.exportVariables) {
                if (phaseOutputs.containsKey(exportKey)) {
                    contextVars.put(exportKey, phaseOutputs.get(exportKey));
                }
            }
            completedPhases++;
            phaseTimings.add(new PhaseTiming(
                pIdx, phase.phaseId, def.id, targetPkg,
                "completed", "ok", phaseDuration, stepCount, 0
            ));

            if (progressListener != null && pIdx + 1 < totalPhases) {
                ChainReport partial = buildReport(
                    chainRunId, chain, "running", false, -1, "", "",
                    totalPhases, completedPhases, 0, 0, totalPhases - completedPhases,
                    usedCoordFallback, accumulatedMs + Math.max(0L, driver.nowMs() - segmentStart), phaseTimings
                );
                progressListener.onPhaseProgress(partial, pIdx);
            }
        }

        if ("completed".equals(finalStatus)) {
            clearCheckpoint(chainRunId);
        }

        long totalMs = accumulatedMs + Math.max(0L, driver.nowMs() - segmentStart);
        int remaining = Math.max(0, totalPhases - completedPhases);
        return buildReport(
            chainRunId, chain, finalStatus, resumable, pendingPhaseIndex, pendingPhaseId, pausedReason,
            pauseDetail, totalPhases, completedPhases, pausedPhases, failedPhases, remaining,
            usedCoordFallback, totalMs, phaseTimings
        );
    }

    private static ChainReport buildReport(
            String chainRunId,
            TemplateModel.ChainDefinition chain,
            String status,
            boolean resumable,
            int pendingPhaseIndex,
            String pendingPhaseId,
            String pausedReason,
            int totalPhases,
            int completedPhases,
            int pausedPhases,
            int failedPhases,
            int remainingPhases,
            boolean usedCoordFallback,
            long totalMs,
            List<PhaseTiming> phaseTimings) {
        return buildReport(
            chainRunId, chain, status, resumable, pendingPhaseIndex, pendingPhaseId, pausedReason,
            null, totalPhases, completedPhases, pausedPhases, failedPhases, remainingPhases,
            usedCoordFallback, totalMs, phaseTimings
        );
    }

    private static ChainReport buildReport(
            String chainRunId,
            TemplateModel.ChainDefinition chain,
            String status,
            boolean resumable,
            int pendingPhaseIndex,
            String pendingPhaseId,
            String pausedReason,
            FlowConcurrencyGuard.PauseDetail pauseDetail,
            int totalPhases,
            int completedPhases,
            int pausedPhases,
            int failedPhases,
            int remainingPhases,
            boolean usedCoordFallback,
            long totalMs,
            List<PhaseTiming> phaseTimings) {
        long sum = 0L;
        long max = 0L;
        for (PhaseTiming pt : phaseTimings) {
            sum += pt.durationMs;
            max = Math.max(max, pt.durationMs);
        }
        long avg = phaseTimings.isEmpty() ? 0L : sum / phaseTimings.size();
        return new ChainReport(
            chainRunId, chain.id, chain.version, status, resumable,
            pendingPhaseIndex, pendingPhaseId, pausedReason,
            totalPhases, completedPhases, pausedPhases, failedPhases, remainingPhases,
            usedCoordFallback, totalMs, avg, max, 0, new ArrayList<>(phaseTimings), pauseDetail
        );
    }
}
