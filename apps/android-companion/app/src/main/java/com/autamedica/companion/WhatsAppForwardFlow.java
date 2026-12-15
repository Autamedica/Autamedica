package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Pure-Java pilot flow: forward a WhatsApp message to groups in batches of <= 5 (#1090).
 *
 * Guarantees:
 * - Enumerates rows strictly by scrolling accessibility nodes (ZERO search typing).
 * - Classifies each row fail-closed: only GROUP_ACTIVE is eligible; individual contacts,
 *   no-longer-participant, admin-only, and ambiguous/duplicate rows are NEVER selected.
 * - Validates before sending: selected == expected batch, 0 excluded, 0 contacts, 0 duplicates.
 * - Persists verified sends in FlowDeduplicationStore so re-runs produce 0 duplicates.
 * - Never sends irreversible actions unless request.authorizedToSend is explicitly true.
 * - Zero coordinates used as primary or fallback mechanism.
 */
final class WhatsAppForwardFlow {
    static final String WHATSAPP_PACKAGE = "com.whatsapp";
    static final String TEMPLATE_ID = "whatsapp_forward_groups";
    static final String TEMPLATE_VERSION = "1.0.0";
    static final int MAX_WHATSAPP_BATCH_SIZE = 5;
    static final long SEND_CONFIRM_TIMEOUT_MS = 5_000L;

    interface UiDriver {
        List<TemplateModel.UiNode> captureNodes();
        String getActivePackage();
        default String getActiveWindowSignature() {
            return getActivePackage();
        }
        boolean isAccessibilityConnected();
        boolean isScreenInteractive();
        boolean isDeviceLocked();
        boolean clickNode(TemplateModel.UiNode node);
        boolean longClickNode(TemplateModel.UiNode node);
        boolean setText(TemplateModel.UiNode node, String value);
        boolean scrollForward();
        boolean scrollBackward();
        default boolean scrollForwardForItem(String itemViewId) {
            return scrollForward();
        }
        default boolean scrollBackwardForItem(String itemViewId) {
            return scrollBackward();
        }
        default boolean pressBack() {
            return false;
        }
        default boolean openApp(String packageName) {
            return false;
        }
        default boolean openUrl(String url) {
            return false;
        }
        boolean tapCoordinate(float x, float y);
        long nowMs();
        void sleepMs(long millis);
    }

    enum RowKind {
        GROUP_ACTIVE,
        GROUP_NO_LONGER_PARTICIPANT,
        GROUP_ADMIN_ONLY,
        INDIVIDUAL_CONTACT,
        AMBIGUOUS
    }

    static final class PickerRow {
        final TemplateModel.UiNode node;
        final String title;
        final String subtitle;
        final boolean selected;
        final boolean enabled;
        final boolean hasGroupMarker;

        PickerRow(
                TemplateModel.UiNode node,
                String title,
                String subtitle,
                boolean selected,
                boolean enabled,
                boolean hasGroupMarker) {
            this.node = node;
            this.title = TemplateModel.safe(title).trim();
            this.subtitle = TemplateModel.safe(subtitle).trim();
            this.selected = selected;
            this.enabled = enabled;
            this.hasGroupMarker = hasGroupMarker;
        }
    }

    static final class ForwardRequest {
        final String runId;
        final String flowId;
        final String sourceChat;
        final String messageHint;
        final String contentHash;
        final List<String> targetGroups;
        final boolean sendToAllGroups;
        final List<String> exclusions;
        final int batchLimit;
        final boolean authorizedToSend;
        final int maxScrolls;

        ForwardRequest(
                String runId,
                String flowId,
                String sourceChat,
                String messageHint,
                String contentHash,
                List<String> targetGroups,
                boolean sendToAllGroups,
                List<String> exclusions,
                int batchLimit,
                boolean authorizedToSend,
                int maxScrolls) {
            this.runId = TemplateModel.safe(runId).isEmpty() ? "wa-run" : runId.trim();
            this.flowId = TemplateModel.safe(flowId).isEmpty() ? TEMPLATE_ID : flowId.trim();
            this.sourceChat = TemplateModel.safe(sourceChat);
            this.messageHint = TemplateModel.safe(messageHint);
            String trimmedHash = TemplateModel.safe(contentHash).trim();
            if (!trimmedHash.isEmpty()) {
                this.contentHash = trimmedHash;
            } else if (!this.sourceChat.trim().isEmpty() || !this.messageHint.trim().isEmpty()) {
                this.contentHash = FlowDeduplicationStore.sha256Hex(this.sourceChat.trim() + "|" + this.messageHint.trim());
            } else {
                // Fail closed: never collapse unrelated forwarded messages onto a constant "|" hash.
                this.contentHash = "";
            }
            this.targetGroups = targetGroups == null ? Collections.emptyList() : new ArrayList<>(targetGroups);
            this.sendToAllGroups = sendToAllGroups;
            this.exclusions = exclusions == null ? Collections.emptyList() : new ArrayList<>(exclusions);
            this.batchLimit = Math.max(1, Math.min(MAX_WHATSAPP_BATCH_SIZE, batchLimit <= 0 ? MAX_WHATSAPP_BATCH_SIZE : batchLimit));
            this.authorizedToSend = authorizedToSend;
            this.maxScrolls = Math.max(1, Math.min(40, maxScrolls <= 0 ? 15 : maxScrolls));
        }
    }

    static final class SkippedEntry {
        final String label;
        final String reason;

        SkippedEntry(String label, String reason) {
            this.label = TemplateModel.safe(label);
            this.reason = TemplateModel.safe(reason);
        }

        String toJson() {
            return "{\"target\":" + TemplateModel.JsonUtil.quote(label)
                + ",\"reason\":" + TemplateModel.JsonUtil.quote(reason)
                + "}";
        }
    }

    static final class ForwardReport {
        final String status;
        final String runId;
        final String flowId;
        final int totalDiscovered;
        final int eligibleGroups;
        final List<String> sentVerified;
        final List<SkippedEntry> skipped;
        final List<String> pending;
        final int batchesExecuted;
        final boolean usedCoordinateFallback;
        final boolean enumerationTruncated;
        final String pausedReason;
        final int pausedAtStep;
        final long elapsedMs;

        ForwardReport(
                String status,
                String runId,
                String flowId,
                int totalDiscovered,
                int eligibleGroups,
                List<String> sentVerified,
                List<SkippedEntry> skipped,
                List<String> pending,
                int batchesExecuted,
                boolean usedCoordinateFallback,
                boolean enumerationTruncated,
                String pausedReason,
                int pausedAtStep,
                long elapsedMs) {
            this.status = TemplateModel.safe(status);
            this.runId = TemplateModel.safe(runId);
            this.flowId = TemplateModel.safe(flowId);
            this.totalDiscovered = totalDiscovered;
            this.eligibleGroups = eligibleGroups;
            this.sentVerified = Collections.unmodifiableList(new ArrayList<>(sentVerified));
            this.skipped = Collections.unmodifiableList(new ArrayList<>(skipped));
            this.pending = Collections.unmodifiableList(new ArrayList<>(pending));
            this.batchesExecuted = batchesExecuted;
            this.usedCoordinateFallback = usedCoordinateFallback;
            this.enumerationTruncated = enumerationTruncated;
            this.pausedReason = TemplateModel.safe(pausedReason);
            this.pausedAtStep = pausedAtStep;
            this.elapsedMs = elapsedMs;
        }

        String toJson() {
            StringBuilder skippedJson = new StringBuilder("[");
            for (int i = 0; i < skipped.size(); i++) {
                if (i > 0) skippedJson.append(',');
                skippedJson.append(skipped.get(i).toJson());
            }
            skippedJson.append(']');

            return "{\"ok\":" + ("completed".equals(status) || "batch_completed".equals(status) || "no_pending_groups".equals(status))
                + ",\"templateId\":" + TemplateModel.JsonUtil.quote(TEMPLATE_ID)
                + ",\"templateVersion\":" + TemplateModel.JsonUtil.quote(TEMPLATE_VERSION)
                + ",\"status\":" + TemplateModel.JsonUtil.quote(status)
                + ",\"runId\":" + TemplateModel.JsonUtil.quote(runId)
                + ",\"flowId\":" + TemplateModel.JsonUtil.quote(flowId)
                + ",\"denominator\":{"
                + "\"totalDiscovered\":" + totalDiscovered
                + ",\"eligibleGroups\":" + eligibleGroups
                + ",\"sentVerified\":" + sentVerified.size()
                + ",\"skipped\":" + skipped.size()
                + ",\"pending\":" + pending.size()
                + "}"
                + ",\"sentVerified\":" + TemplateModel.JsonUtil.stringList(sentVerified)
                + ",\"skipped\":" + skippedJson
                + ",\"pending\":" + TemplateModel.JsonUtil.stringList(pending)
                + ",\"batchesExecuted\":" + batchesExecuted
                + ",\"usedCoordinateFallback\":" + usedCoordinateFallback
                + ",\"enumerationTruncated\":" + enumerationTruncated
                + ",\"pausedReason\":" + TemplateModel.JsonUtil.quote(pausedReason)
                + ",\"pausedAtStep\":" + pausedAtStep
                + ",\"elapsedMs\":" + elapsedMs
                + "}";
        }
    }

    private static final class DiscoveredRow {
        final String key;
        final String displayTitle;
        final String subtitle;
        RowKind kind;

        DiscoveredRow(String key, String displayTitle, String subtitle, RowKind kind) {
            this.key = key;
            this.displayTitle = displayTitle;
            this.subtitle = TemplateModel.safe(subtitle);
            this.kind = kind;
        }
    }

    private WhatsAppForwardFlow() {}

    static RowKind classifyPickerRow(PickerRow row) {
        if (row == null || row.title.isEmpty()) return RowKind.AMBIGUOUS;
        String sub = row.subtitle.toLowerCase(Locale.ROOT);

        if (containsAny(sub,
                "você não é mais participante",
                "voce nao e mais participante",
                "não faz mais parte",
                "nao faz mais parte",
                "ya no eres participante",
                "ya no participas",
                "no longer a participant",
                "you left")) {
            return RowKind.GROUP_NO_LONGER_PARTICIPANT;
        }
        if (containsAny(sub,
                "somente admins",
                "apenas admins",
                "somente administradores",
                "apenas administradores",
                "solo administradores",
                "only admins")) {
            return RowKind.GROUP_ADMIN_ONLY;
        }
        if (!row.enabled && row.hasGroupMarker) {
            return RowKind.GROUP_ADMIN_ONLY;
        }

        boolean explicitGroupSubtitle = containsAny(sub,
            "participante", "membro", "member", "grupo", "você,", "voce,",
            "tú,", "tu,", "you,", "~");
        if (row.hasGroupMarker || explicitGroupSubtitle) {
            return row.enabled ? RowKind.GROUP_ACTIVE : RowKind.GROUP_ADMIN_ONLY;
        }

        // Fail-closed: never treat a row lacking explicit group evidence as a group.
        return RowKind.INDIVIDUAL_CONTACT;
    }

    static boolean isPickerRowNode(TemplateModel.UiNode node) {
        if (node == null || !node.visible) return false;
        if ("com.whatsapp:id/contactpicker_row".equals(node.viewId)
                || "com.whatsapp:id/row_container".equals(node.viewId)
                || "com.whatsapp:id/contact_row_container".equals(node.viewId)) {
            return true;
        }
        return node.clickable && !node.text.isEmpty()
            && !"com.whatsapp:id/send".equals(node.viewId)
            && !"com.whatsapp:id/fab".equals(node.viewId)
            && !"com.whatsapp:id/menuitem_search".equals(node.viewId)
            && !isSelectedChipNode(node)
            && (!node.subtitle.isEmpty() || node.hasGroupMarker || node.viewId.contains("row"));
    }

    static boolean isSelectedChipNode(TemplateModel.UiNode node) {
        if (node == null || !node.visible) return false;
        String id = node.viewId.toLowerCase(Locale.ROOT);
        return id.contains("selected_item") || id.contains("selected_contact") || id.contains("selection_chip");
    }

    static ForwardReport execute(
            ForwardRequest req,
            UiDriver driver,
            FlowDeduplicationStore dedup,
            FlowConcurrencyGuard guard) {
        long startMs = driver.nowMs();
        List<String> sentVerified = new ArrayList<>();
        List<SkippedEntry> skipped = new ArrayList<>();
        List<String> pending = new ArrayList<>();
        int batchesExecuted = 0;

        Set<String> exclusionKeys = new LinkedHashSet<>();
        for (String ex : req.exclusions) {
            String key = FlowDeduplicationStore.normalizeTargetKey(ex);
            if (!key.isEmpty()) exclusionKeys.add(key);
        }
        Set<String> explicitTargetKeys = new LinkedHashSet<>();
        for (String target : req.targetGroups) {
            String key = FlowDeduplicationStore.normalizeTargetKey(target);
            if (!key.isEmpty()) explicitTargetKeys.add(key);
        }
        // Fail closed: require an explicit content_hash or message metadata for safe deduplication.
        if (req.contentHash.isEmpty()) {
            return buildReport("content_identity_required", req, 0, 0,
                sentVerified, skipped, pending, 0,
                "content_hash_or_message_metadata_required", 0, driver.nowMs() - startMs);
        }
        // Fail closed: send_to_all=false with an empty target list must NEVER send to all groups.
        if (!req.sendToAllGroups && explicitTargetKeys.isEmpty()) {
            return buildReport("target_groups_required", req, 0, 0,
                sentVerified, skipped, pending, 0,
                "send_to_all_false_with_empty_targets", 0, driver.nowMs() - startMs);
        }

        // Verify WhatsApp is actually in foreground before reading or scrolling anything.
        String initialPkg = TemplateModel.safe(driver.getActivePackage());
        if (!WHATSAPP_PACKAGE.equals(initialPkg)) {
            return buildReport("package_mismatch", req, 0, 0,
                sentVerified, skipped, pending, 0,
                "expected=" + WHATSAPP_PACKAGE + ":actual=" + initialPkg, 0, driver.nowMs() - startMs);
        }

        // Phase 1: Enumerate picker rows strictly by scrolling nodes (zero search typing).
        Map<String, DiscoveredRow> discovered = new LinkedHashMap<>();
        Set<String> prevPageKeys = new LinkedHashSet<>();
        Set<String> keysLeftViewport = new LinkedHashSet<>();
        boolean enumerationTruncated = false;
        int stepCounter = 0;
        int idleScrolls = 0;
        for (int scrollIdx = 0; scrollIdx <= req.maxScrolls; scrollIdx++) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                stepCounter++,
                driver.isAccessibilityConnected(),
                driver.isScreenInteractive(),
                driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return buildReport(FlowConcurrencyGuard.toReasonCode(pre), req, discovered.size(), 0,
                    sentVerified, skipped, pending, batchesExecuted, guard.getPauseReason(),
                    guard.getPausedAtStep(), driver.nowMs() - startMs);
            }
            String currentPkg = TemplateModel.safe(driver.getActivePackage());
            if (!WHATSAPP_PACKAGE.equals(currentPkg)) {
                return buildReport("package_mismatch", req, discovered.size(), 0,
                    sentVerified, skipped, pending, batchesExecuted,
                    "expected=" + WHATSAPP_PACKAGE + ":actual=" + currentPkg,
                    stepCounter - 1, driver.nowMs() - startMs);
            }

            List<PickerRow> visibleRows = extractPickerRows(driver.captureNodes());
            int newFound = 0;
            Set<String> seenInThisPage = new LinkedHashSet<>();
            for (PickerRow row : visibleRows) {
                String key = FlowDeduplicationStore.normalizeTargetKey(row.title);
                if (key.isEmpty()) continue;
                RowKind kind = classifyPickerRow(row);
                if (seenInThisPage.contains(key)) {
                    // Two visible rows with the exact same name on one screen = ambiguous!
                    DiscoveredRow existing = discovered.get(key);
                    if (existing != null) existing.kind = RowKind.AMBIGUOUS;
                    continue;
                }
                seenInThisPage.add(key);
                DiscoveredRow existing = discovered.get(key);
                if (existing == null) {
                    discovered.put(key, new DiscoveredRow(key, row.title, row.subtitle, kind));
                    newFound++;
                } else if (existing.kind != RowKind.AMBIGUOUS) {
                    // Same title reappearing after leaving the viewport, or with different subtitle/kind,
                    // may represent two distinct chats -> fail closed as AMBIGUOUS.
                    boolean leftViewportEarlier = keysLeftViewport.contains(key);
                    boolean subtitleDiffers = !existing.subtitle.equals(row.subtitle);
                    if (leftViewportEarlier || subtitleDiffers || existing.kind != kind) {
                        existing.kind = RowKind.AMBIGUOUS;
                    }
                }
            }
            for (String prevKey : prevPageKeys) {
                if (!seenInThisPage.contains(prevKey)) {
                    keysLeftViewport.add(prevKey);
                }
            }
            prevPageKeys = seenInThisPage;

            if (newFound == 0) {
                idleScrolls++;
                if (idleScrolls >= 2) break;
            } else {
                idleScrolls = 0;
            }
            if (scrollIdx >= req.maxScrolls) {
                enumerationTruncated = true;
                break;
            }

            guard.beginOwnAction(driver.nowMs(), 900L);
            boolean scrolled = driver.scrollForward();
            guard.endOwnAction(driver.nowMs());
            if (!scrolled) break;
            driver.sleepMs(80L);
        }

        // Phase 2: Classify discovered rows, filter exclusions & already-sent entries.
        List<DiscoveredRow> eligibleQueue = new ArrayList<>();
        for (DiscoveredRow row : discovered.values()) {
            if (row.kind == RowKind.INDIVIDUAL_CONTACT) {
                skipped.add(new SkippedEntry(row.displayTitle, "individual_contact"));
                continue;
            }
            if (row.kind == RowKind.GROUP_NO_LONGER_PARTICIPANT) {
                skipped.add(new SkippedEntry(row.displayTitle, "no_longer_participant"));
                continue;
            }
            if (row.kind == RowKind.GROUP_ADMIN_ONLY) {
                skipped.add(new SkippedEntry(row.displayTitle, "admin_only"));
                continue;
            }
            if (row.kind == RowKind.AMBIGUOUS) {
                skipped.add(new SkippedEntry(row.displayTitle, "ambiguous_row"));
                continue;
            }
            if (exclusionKeys.contains(row.key)) {
                skipped.add(new SkippedEntry(row.displayTitle, "excluded"));
                continue;
            }
            if (!req.sendToAllGroups && !explicitTargetKeys.contains(row.key)) {
                skipped.add(new SkippedEntry(row.displayTitle, "not_in_target_list"));
                continue;
            }
            if (dedup.hasSent(req.flowId, row.key, req.contentHash)) {
                skipped.add(new SkippedEntry(row.displayTitle, "already_sent"));
                continue;
            }
            eligibleQueue.add(row);
        }

        List<String> missingTargetTitles = new ArrayList<>();
        if (!req.sendToAllGroups) {
            Set<String> seenMissingKeys = new LinkedHashSet<>();
            for (String requestedTitle : req.targetGroups) {
                String key = FlowDeduplicationStore.normalizeTargetKey(requestedTitle);
                if (key.isEmpty() || exclusionKeys.contains(key) || seenMissingKeys.contains(key)) {
                    continue;
                }
                if (!discovered.containsKey(key)) {
                    seenMissingKeys.add(key);
                    String trimmed = TemplateModel.safe(requestedTitle).trim();
                    missingTargetTitles.add(trimmed);
                    skipped.add(new SkippedEntry(trimmed, "target_not_found"));
                }
            }
        }

        for (DiscoveredRow row : eligibleQueue) {
            pending.add(row.displayTitle);
        }
        int eligibleCount = eligibleQueue.size();
        if (eligibleQueue.isEmpty()) {
            String emptyStatus;
            String emptyReason;
            if (enumerationTruncated) {
                emptyStatus = "scan_truncated";
                emptyReason = "max_scrolls_reached";
            } else if (!missingTargetTitles.isEmpty()) {
                emptyStatus = "targets_not_found";
                emptyReason = "missing_targets_count=" + missingTargetTitles.size();
            } else {
                emptyStatus = "no_pending_groups";
                emptyReason = "";
            }
            return buildReport(emptyStatus, req, discovered.size(), 0,
                sentVerified, skipped, pending, 0, emptyReason, -1,
                driver.nowMs() - startMs, enumerationTruncated);
        }

        // Phase 3: Execute AT MOST ONE verified batch (<= batchLimit, max 5) per invocation.
        // Real WhatsApp closes the forward picker after clicking Send, so callers reopen the
        // forward picker for subsequent pending groups when status == "batch_completed".
        int batchEnd = Math.min(eligibleQueue.size(), req.batchLimit);
        List<DiscoveredRow> batch = eligibleQueue.subList(0, batchEnd);
        Set<String> expectedBatchKeys = new LinkedHashSet<>();
        for (DiscoveredRow item : batch) expectedBatchKeys.add(item.key);

        for (DiscoveredRow item : batch) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                stepCounter++,
                driver.isAccessibilityConnected(),
                driver.isScreenInteractive(),
                driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return buildReport(FlowConcurrencyGuard.toReasonCode(pre), req, discovered.size(),
                    eligibleCount, sentVerified, skipped, pending, batchesExecuted,
                    guard.getPauseReason(), guard.getPausedAtStep(), driver.nowMs() - startMs);
            }
            String activePkg = TemplateModel.safe(driver.getActivePackage());
            if (!WHATSAPP_PACKAGE.equals(activePkg)) {
                return buildReport("package_mismatch", req, discovered.size(), eligibleCount,
                    sentVerified, skipped, pending, batchesExecuted,
                    "expected=" + WHATSAPP_PACKAGE + ":actual=" + activePkg,
                    stepCounter - 1, driver.nowMs() - startMs);
            }

            ElementSelectorResolver.ResolutionResult found = locateUniqueRowAcrossScrolls(item, req.maxScrolls, driver, guard);
            if (!found.isOk()) {
                String status = found.status == TemplateModel.ResolutionStatus.AMBIGUOUS ? "ambiguous" : "not_found";
                return buildReport(status, req, discovered.size(), eligibleCount,
                    sentVerified, skipped, pending, batchesExecuted,
                    found.reason + ":" + item.displayTitle, stepCounter - 1, driver.nowMs() - startMs);
            }

            if (!found.node.selected && !found.node.checked) {
                guard.beginOwnAction(driver.nowMs(), 900L);
                boolean clicked = driver.clickNode(found.node);
                guard.endOwnAction(driver.nowMs());
                if (!clicked) {
                    return buildReport("action_failed", req, discovered.size(), eligibleCount,
                        sentVerified, skipped, pending, batchesExecuted,
                        "click_failed:" + item.displayTitle, stepCounter - 1, driver.nowMs() - startMs);
                }
            }
        }

        // Pre-send validation gate: selected MUST equal expected batch, 0 excluded, 0 contacts, 0 duplicates.
        String validationError = validateSelectedBeforeSend(
            driver.captureNodes(), discovered, expectedBatchKeys, exclusionKeys, dedup, req
        );
        if (validationError != null) {
            return buildReport("validation_failed", req, discovered.size(), eligibleCount,
                sentVerified, skipped, pending, batchesExecuted,
                validationError, stepCounter, driver.nowMs() - startMs);
        }

        if (!req.authorizedToSend) {
            return buildReport("awaiting_authorization", req, discovered.size(), eligibleCount,
                sentVerified, skipped, pending, batchesExecuted,
                "authorization_required_before_send", stepCounter, driver.nowMs() - startMs);
        }

        FlowConcurrencyGuard.CheckResult preSend = guard.checkPreStep(
            stepCounter++,
            driver.isAccessibilityConnected(),
            driver.isScreenInteractive(),
            driver.isDeviceLocked()
        );
        if (preSend != FlowConcurrencyGuard.CheckResult.OK) {
            return buildReport(FlowConcurrencyGuard.toReasonCode(preSend), req, discovered.size(),
                eligibleCount, sentVerified, skipped, pending, batchesExecuted,
                guard.getPauseReason(), guard.getPausedAtStep(), driver.nowMs() - startMs);
        }
        String preSendPkg = TemplateModel.safe(driver.getActivePackage());
        if (!WHATSAPP_PACKAGE.equals(preSendPkg)) {
            return buildReport("package_mismatch", req, discovered.size(), eligibleCount,
                sentVerified, skipped, pending, batchesExecuted,
                "expected=" + WHATSAPP_PACKAGE + ":actual=" + preSendPkg,
                stepCounter - 1, driver.nowMs() - startMs);
        }

        ElementSelectorResolver.ResolutionResult sendBtn = resolveSendButton(driver.captureNodes());
        if (!sendBtn.isOk()) {
            return buildReport(
                sendBtn.status == TemplateModel.ResolutionStatus.AMBIGUOUS ? "ambiguous" : "not_found",
                req, discovered.size(), eligibleCount,
                sentVerified, skipped, pending, batchesExecuted,
                "send_button:" + sendBtn.reason, stepCounter - 1, driver.nowMs() - startMs
            );
        }

        guard.beginOwnAction(driver.nowMs(), 1_200L);
        boolean sentClicked = driver.clickNode(sendBtn.node);
        guard.endOwnAction(driver.nowMs());
        if (!sentClicked) {
            return buildReport("send_failed", req, discovered.size(), eligibleCount,
                sentVerified, skipped, pending, batchesExecuted,
                "send_click_failed", stepCounter - 1, driver.nowMs() - startMs);
        }

        // Confirm that WhatsApp actually completed the forward transition (picker closed,
        // Send button gone, no selected chips/rows left) BEFORE writing dedup or sentVerified.
        boolean confirmed = confirmSendCompleted(driver, guard, stepCounter);
        if (!confirmed) {
            String unconfirmedReason = guard.isPausedOrStopped()
                ? guard.getPauseReason()
                : "send_not_confirmed_within_timeout";
            return buildReport("send_unconfirmed", req, discovered.size(), eligibleCount,
                sentVerified, skipped, pending, batchesExecuted,
                unconfirmedReason, stepCounter, driver.nowMs() - startMs);
        }

        long sentAt = driver.nowMs();
        List<String> dedupFailed = new ArrayList<>();
        for (DiscoveredRow item : batch) {
            boolean persisted = dedup.recordSent(req.flowId, item.key, req.contentHash, sentAt, req.runId);
            if (persisted) {
                sentVerified.add(item.displayTitle);
                pending.remove(item.displayTitle);
            } else {
                dedupFailed.add(item.displayTitle);
            }
        }
        batchesExecuted = 1;

        if (!dedupFailed.isEmpty()) {
            return buildReport(
                "dedup_persist_failed",
                req,
                discovered.size(),
                eligibleCount,
                sentVerified,
                skipped,
                pending,
                batchesExecuted,
                "dedup_insert_failed_count=" + dedupFailed.size(),
                stepCounter,
                driver.nowMs() - startMs,
                enumerationTruncated
            );
        }

        String finalStatus;
        String finalReason;
        if (!pending.isEmpty()) {
            finalStatus = "batch_completed";
            finalReason = enumerationTruncated
                ? "max_scrolls_reached"
                : (!missingTargetTitles.isEmpty() ? "missing_targets_count=" + missingTargetTitles.size() : "");
        } else if (enumerationTruncated) {
            finalStatus = "scan_truncated";
            finalReason = "max_scrolls_reached";
        } else if (!missingTargetTitles.isEmpty()) {
            finalStatus = "targets_not_found";
            finalReason = "missing_targets_count=" + missingTargetTitles.size();
        } else {
            finalStatus = "completed";
            finalReason = "";
        }
        return buildReport(finalStatus, req, discovered.size(), eligibleCount,
            sentVerified, skipped, pending, batchesExecuted, finalReason, -1,
            driver.nowMs() - startMs, enumerationTruncated);
    }

    private static boolean confirmSendCompleted(
            UiDriver driver,
            FlowConcurrencyGuard guard,
            int stepIndex) {
        long deadline = driver.nowMs() + SEND_CONFIRM_TIMEOUT_MS;
        while (true) {
            FlowConcurrencyGuard.CheckResult pre = guard.checkPreStep(
                stepIndex,
                driver.isAccessibilityConnected(),
                driver.isScreenInteractive(),
                driver.isDeviceLocked()
            );
            if (pre != FlowConcurrencyGuard.CheckResult.OK) {
                return false;
            }
            if (!WHATSAPP_PACKAGE.equals(TemplateModel.safe(driver.getActivePackage()))) {
                return false;
            }
            List<TemplateModel.UiNode> postNodes = driver.captureNodes();
            boolean sendGone = resolveSendButton(postNodes).status == TemplateModel.ResolutionStatus.NOT_FOUND;
            boolean chipsGone = collectSelectedKeys(postNodes).isEmpty();
            boolean pickerRowsGone = extractPickerRows(postNodes).isEmpty();
            if (sendGone && chipsGone && pickerRowsGone) {
                return true;
            }
            if (driver.nowMs() >= deadline) {
                return false;
            }
            driver.sleepMs(50L);
        }
    }

    private static Set<String> collectSelectedKeys(List<TemplateModel.UiNode> nodes) {
        Set<String> selectedKeys = new LinkedHashSet<>();
        if (nodes == null) return selectedKeys;
        for (TemplateModel.UiNode node : nodes) {
            if (node == null || !node.visible) continue;
            if ((isPickerRowNode(node) && (node.selected || node.checked)) || isSelectedChipNode(node)) {
                String key = FlowDeduplicationStore.normalizeTargetKey(node.text);
                if (!key.isEmpty()) selectedKeys.add(key);
            }
        }
        return selectedKeys;
    }

    private static ElementSelectorResolver.ResolutionResult locateUniqueRowAcrossScrolls(
            DiscoveredRow target,
            int maxScrolls,
            UiDriver driver,
            FlowConcurrencyGuard guard) {
        TemplateModel.Selector selector = TemplateModel.Selector.builder()
            .textEquals(target.displayTitle)
            .requireVisible(Boolean.TRUE)
            .requireEnabled(Boolean.TRUE)
            .build();

        ElementSelectorResolver.ResolutionResult res = ElementSelectorResolver.resolveUnique(
            extractRowNodes(driver.captureNodes()), selector
        );
        if (res.status == TemplateModel.ResolutionStatus.OK
                || res.status == TemplateModel.ResolutionStatus.AMBIGUOUS
                || res.status == TemplateModel.ResolutionStatus.VALIDATION_FAILED) {
            return res;
        }

        // Scroll backward first (picker may be at bottom after Phase 1 enumeration).
        for (int i = 0; i < maxScrolls; i++) {
            guard.beginOwnAction(driver.nowMs(), 800L);
            boolean moved = driver.scrollBackward();
            guard.endOwnAction(driver.nowMs());
            if (!moved) break;
            driver.sleepMs(50L);
            res = ElementSelectorResolver.resolveUnique(extractRowNodes(driver.captureNodes()), selector);
            if (res.status != TemplateModel.ResolutionStatus.NOT_FOUND) return res;
        }

        for (int i = 0; i < maxScrolls; i++) {
            guard.beginOwnAction(driver.nowMs(), 800L);
            boolean moved = driver.scrollForward();
            guard.endOwnAction(driver.nowMs());
            if (!moved) break;
            driver.sleepMs(50L);
            res = ElementSelectorResolver.resolveUnique(extractRowNodes(driver.captureNodes()), selector);
            if (res.status != TemplateModel.ResolutionStatus.NOT_FOUND) return res;
        }
        return res;
    }

    private static String validateSelectedBeforeSend(
            List<TemplateModel.UiNode> nodes,
            Map<String, DiscoveredRow> discovered,
            Set<String> expectedBatchKeys,
            Set<String> exclusionKeys,
            FlowDeduplicationStore dedup,
            ForwardRequest req) {
        Set<String> selectedKeys = collectSelectedKeys(nodes);

        for (String selectedKey : selectedKeys) {
            if (exclusionKeys.contains(selectedKey)) {
                return "excluded_target_selected:" + selectedKey;
            }
            DiscoveredRow info = discovered.get(selectedKey);
            if (info == null || info.kind != RowKind.GROUP_ACTIVE) {
                return "non_group_or_unknown_selected:" + selectedKey;
            }
            if (dedup.hasSent(req.flowId, selectedKey, req.contentHash)) {
                return "duplicate_target_selected:" + selectedKey;
            }
        }
        if (!selectedKeys.equals(expectedBatchKeys)) {
            return "selection_mismatch:expected=" + expectedBatchKeys.size() + ":actual=" + selectedKeys.size();
        }
        return null;
    }

    private static ElementSelectorResolver.ResolutionResult resolveSendButton(List<TemplateModel.UiNode> nodes) {
        ElementSelectorResolver.ResolutionResult byId = ElementSelectorResolver.resolveUnique(
            nodes,
            TemplateModel.Selector.builder()
                .viewId("com.whatsapp:id/send")
                .requireVisible(Boolean.TRUE)
                .requireEnabled(Boolean.TRUE)
                .build()
        );
        if (byId.status != TemplateModel.ResolutionStatus.NOT_FOUND) {
            return byId;
        }
        ElementSelectorResolver.ResolutionResult byDesc = ElementSelectorResolver.resolveUnique(
            nodes,
            TemplateModel.Selector.builder()
                .contentDescContains("enviar")
                .requireVisible(Boolean.TRUE)
                .requireEnabled(Boolean.TRUE)
                .build()
        );
        if (byDesc.status != TemplateModel.ResolutionStatus.NOT_FOUND) {
            return byDesc;
        }
        return ElementSelectorResolver.resolveUnique(
            nodes,
            TemplateModel.Selector.builder()
                .textEquals("Enviar")
                .requireVisible(Boolean.TRUE)
                .requireEnabled(Boolean.TRUE)
                .build()
        );
    }

    private static List<PickerRow> extractPickerRows(List<TemplateModel.UiNode> nodes) {
        List<PickerRow> rows = new ArrayList<>();
        if (nodes == null) return rows;
        for (TemplateModel.UiNode node : nodes) {
            if (!isPickerRowNode(node)) continue;
            rows.add(new PickerRow(
                node,
                node.text,
                node.subtitle,
                node.selected || node.checked,
                node.enabled,
                node.hasGroupMarker
            ));
        }
        return rows;
    }

    private static List<TemplateModel.UiNode> extractRowNodes(List<TemplateModel.UiNode> nodes) {
        List<TemplateModel.UiNode> rowNodes = new ArrayList<>();
        if (nodes == null) return rowNodes;
        for (TemplateModel.UiNode node : nodes) {
            if (isPickerRowNode(node)) rowNodes.add(node);
        }
        return rowNodes;
    }

    private static boolean containsAny(String haystack, String... needles) {
        if (haystack == null || haystack.isEmpty()) return false;
        for (String needle : needles) {
            if (haystack.contains(needle)) return true;
        }
        return false;
    }

    private static ForwardReport buildReport(
            String status,
            ForwardRequest req,
            int totalDiscovered,
            int eligibleCount,
            List<String> sentVerified,
            List<SkippedEntry> skipped,
            List<String> pending,
            int batchesExecuted,
            String pausedReason,
            int pausedAtStep,
            long elapsedMs) {
        return buildReport(
            status, req, totalDiscovered, eligibleCount, sentVerified, skipped, pending,
            batchesExecuted, pausedReason, pausedAtStep, elapsedMs, false
        );
    }

    private static ForwardReport buildReport(
            String status,
            ForwardRequest req,
            int totalDiscovered,
            int eligibleCount,
            List<String> sentVerified,
            List<SkippedEntry> skipped,
            List<String> pending,
            int batchesExecuted,
            String pausedReason,
            int pausedAtStep,
            long elapsedMs,
            boolean enumerationTruncated) {
        return new ForwardReport(
            status,
            req.runId,
            req.flowId,
            totalDiscovered,
            eligibleCount,
            sentVerified,
            skipped,
            pending,
            batchesExecuted,
            false,
            enumerationTruncated,
            pausedReason,
            pausedAtStep,
            Math.max(0L, elapsedMs)
        );
    }
}
