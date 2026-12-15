package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Pure-Java fail-closed selector matcher and PII-redacted Study Mode capture (#1090).
 *
 * Ambiguity rule: if more than one node matches the selector, ALWAYS return AMBIGUOUS
 * and stop. Never pick the first match silently.
 */
final class ElementSelectorResolver {
    private static final String[] SENSITIVE_VIEW_ID_TOKENS = {
        "message", "msg", "entry", "input", "chat", "conversation", "contact",
        "snippet", "notification", "toast", "body", "caption", "phone", "email",
        "otp", "pin", "password", "token", "auth", "search", "status", "subtitle",
        "row_name", "row_sub", "header_title"
    };

    private static final String[] MESSAGING_PACKAGES = {
        "com.whatsapp", "com.whatsapp.w4b", "org.telegram", "com.instagram.android",
        "com.facebook.orca", "com.google.android.apps.messaging", "com.google.android.gm"
    };

    private static final String[] WA_STRUCTURAL_VIEW_ID_TOKENS = {
        "group_badge", "group_icon", "group_photo", "group_avatar",
        "group_subtitle", "community_icon", "community_badge", "contactpicker_row_group",
        "subgroup_contact_photo", "community_announcement_group_photo", "group_contact_photo"
    };

    private static final String[] WA_GROUP_DESC_TOKENS = {
        "group_badge", "group_icon", "group_photo", "group_avatar",
        "participants", "participante", "membro", "member",
        "grupo", "group", "comunidad", "community"
    };

    private static final String[] WA_NON_PARTICIPANT_PHRASES = {
        "ya no eres participante",
        "no puedes enviar mensajes",
        "saliste del grupo",
        "saliste de este grupo",
        "te eliminaron del grupo",
        "fuiste eliminado del grupo",
        "voce nao participa mais",
        "voce nao pode enviar mensagens",
        "voce saiu do grupo",
        "voce foi removido",
        "you're no longer a participant",
        "you are no longer a participant"
    };

    private ElementSelectorResolver() {}

    static boolean isRowTitleViewId(String viewId) {
        String lower = TemplateModel.safe(viewId).toLowerCase(Locale.ROOT);
        return lower.contains("contact_name")
            || lower.contains("row_name")
            || lower.endsWith(":id/title");
    }

    static boolean isHorizontalScrollContainer(String className, String viewId) {
        String cls = TemplateModel.safe(className).toLowerCase(Locale.ROOT);
        String vid = TemplateModel.safe(viewId).toLowerCase(Locale.ROOT);
        if (cls.contains("viewpager") || cls.contains("horizontalscrollview") || cls.contains("tablayout")) {
            return true;
        }
        return vid.contains(":id/pager")
            || vid.contains("view_pager")
            || vid.contains("filter_recycler_view")
            || vid.contains("horizontal");
    }

    static boolean isVerticalScrollableNode(
            String className,
            String viewId,
            boolean scrollable,
            boolean visibleToUser,
            int left,
            int top,
            int right,
            int bottom,
            boolean hasVerticalScrollAction,
            boolean hasHorizontalScrollAction) {
        if (!scrollable || !visibleToUser) return false;
        int width = right - left;
        int height = bottom - top;
        if (width <= 0 || height <= 0) return false;
        if (isHorizontalScrollContainer(className, viewId)) return false;
        if (hasHorizontalScrollAction && !hasVerticalScrollAction) return false;
        // Reject wide horizontal filter/chip/avatar strips (e.g., [0, 256, 1080, 409]) unless explicit vertical actions exist.
        if (!hasVerticalScrollAction && width >= height * 2) return false;
        return true;
    }

    /**
     * Classifies whether a row or child node unambiguously indicates a WhatsApp group
     * without matching free-form 1-on-1 message preview substrings.
     */
    static boolean containsWhatsAppGroupMarker(String viewId, String contentDesc, String text) {
        String normId = TemplateModel.normalizeMatchText(viewId);
        if (!normId.isEmpty()) {
            for (String token : WA_STRUCTURAL_VIEW_ID_TOKENS) {
                if (normId.contains(token)) return true;
            }
        }
        String normDesc = TemplateModel.normalizeMatchText(contentDesc);
        if (!normDesc.isEmpty()) {
            for (String token : WA_GROUP_DESC_TOKENS) {
                if (normDesc.contains(token)) return true;
            }
        }
        String normText = TemplateModel.normalizeMatchText(text);
        if (!normText.isEmpty()) {
            if ("saliste".equals(normText) || "voce saiu".equals(normText) || "you left".equals(normText)) {
                return true;
            }
            for (String phrase : WA_NON_PARTICIPANT_PHRASES) {
                if (normText.contains(phrase)) return true;
            }
        }
        return false;
    }

    static final class ResolutionResult {
        final TemplateModel.ResolutionStatus status;
        final TemplateModel.UiNode node;
        final int matchCount;
        final String reason;
        final String matchedText;
        final String matchedViewId;

        ResolutionResult(
                TemplateModel.ResolutionStatus status,
                TemplateModel.UiNode node,
                int matchCount,
                String reason,
                String matchedText,
                String matchedViewId) {
            this.status = status;
            this.node = node;
            this.matchCount = matchCount;
            this.reason = TemplateModel.safe(reason);
            this.matchedText = TemplateModel.safe(matchedText);
            this.matchedViewId = TemplateModel.safe(matchedViewId);
        }

        boolean isOk() {
            return status == TemplateModel.ResolutionStatus.OK && node != null;
        }
    }

    static ResolutionResult resolveUnique(
            List<TemplateModel.UiNode> nodes,
            TemplateModel.Selector selector) {
        if (selector == null || !selector.hasAnyLocator()) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.VALIDATION_FAILED, null, 0,
                "selector_empty", "", ""
            );
        }
        if (nodes == null || nodes.isEmpty()) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.NOT_FOUND, null, 0,
                "no_nodes_available", "", ""
            );
        }

        List<TemplateModel.UiNode> matches = new ArrayList<>();
        for (TemplateModel.UiNode node : nodes) {
            if (node == null) continue;
            if (matchesLocator(node, selector)) {
                matches.add(node);
            }
        }

        if (matches.isEmpty()) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.NOT_FOUND, null, 0,
                "element_not_found", "", ""
            );
        }
        if (matches.size() > 1) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.AMBIGUOUS, null, matches.size(),
                "multiple_matches:" + matches.size(),
                matches.get(0).text,
                matches.get(0).viewId
            );
        }

        TemplateModel.UiNode single = matches.get(0);
        String failedPredicate = validatePredicates(single, selector);
        if (failedPredicate != null) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.VALIDATION_FAILED, single, 1,
                failedPredicate, single.text, single.viewId
            );
        }
        return new ResolutionResult(
            TemplateModel.ResolutionStatus.OK, single, 1,
            "ok", single.text, single.viewId
        );
    }

    /**
     * Resolves a unique node across alternative selectors (e.g. es-AR / pt-BR locale variants).
     * Still strictly fail-closed: if more than one distinct node matches across all alternatives,
     * returns AMBIGUOUS and NEVER picks the first match silently.
     */
    static ResolutionResult resolveUniqueAnyOf(
            List<TemplateModel.UiNode> nodes,
            List<TemplateModel.Selector> selectors) {
        if (selectors == null || selectors.isEmpty()) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.VALIDATION_FAILED, null, 0,
                "selector_empty", "", ""
            );
        }
        if (selectors.size() == 1) {
            return resolveUnique(nodes, selectors.get(0));
        }
        if (nodes == null || nodes.isEmpty()) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.NOT_FOUND, null, 0,
                "no_nodes_available", "", ""
            );
        }

        boolean anyValidSelector = false;
        Map<String, TemplateModel.UiNode> distinctMatches = new LinkedHashMap<>();
        List<TemplateModel.Selector> matchingSelectors = new ArrayList<>();
        for (TemplateModel.Selector selector : selectors) {
            if (selector == null || !selector.hasAnyLocator()) continue;
            anyValidSelector = true;
            for (TemplateModel.UiNode node : nodes) {
                if (node == null) continue;
                if (matchesLocator(node, selector)) {
                    String key = !node.path.isEmpty()
                        ? node.path
                        : (node.viewId + "@" + System.identityHashCode(node));
                    distinctMatches.put(key, node);
                    if (!matchingSelectors.contains(selector)) {
                        matchingSelectors.add(selector);
                    }
                }
            }
        }
        if (!anyValidSelector) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.VALIDATION_FAILED, null, 0,
                "selector_empty", "", ""
            );
        }
        if (distinctMatches.isEmpty()) {
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.NOT_FOUND, null, 0,
                "element_not_found", "", ""
            );
        }
        if (distinctMatches.size() > 1) {
            TemplateModel.UiNode first = distinctMatches.values().iterator().next();
            return new ResolutionResult(
                TemplateModel.ResolutionStatus.AMBIGUOUS, null, distinctMatches.size(),
                "multiple_matches:" + distinctMatches.size(),
                first.text, first.viewId
            );
        }

        TemplateModel.UiNode single = distinctMatches.values().iterator().next();
        String lastFailure = "validation_failed";
        for (TemplateModel.Selector selector : matchingSelectors) {
            if (!matchesLocator(single, selector)) continue;
            String failedPredicate = validatePredicates(single, selector);
            if (failedPredicate == null) {
                return new ResolutionResult(
                    TemplateModel.ResolutionStatus.OK, single, 1,
                    "ok", single.text, single.viewId
                );
            }
            lastFailure = failedPredicate;
        }
        return new ResolutionResult(
            TemplateModel.ResolutionStatus.VALIDATION_FAILED, single, 1,
            lastFailure, single.text, single.viewId
        );
    }

    private static boolean matchesLocator(TemplateModel.UiNode node, TemplateModel.Selector selector) {
        if (!selector.viewId.isEmpty() && !selector.viewId.equals(node.viewId)) {
            return false;
        }
        if (!selector.className.isEmpty() && !node.className.equalsIgnoreCase(selector.className)) {
            return false;
        }
        if (!selector.textEquals.isEmpty()) {
            if (!TemplateModel.normalizeMatchText(node.text)
                    .equals(TemplateModel.normalizeMatchText(selector.textEquals))) {
                return false;
            }
        }
        if (!selector.textContains.isEmpty()) {
            String needle = TemplateModel.normalizeMatchText(selector.textContains);
            String hay = TemplateModel.normalizeMatchText(node.text);
            if (!hay.contains(needle)) {
                return false;
            }
        }
        if (!selector.contentDescContains.isEmpty()) {
            String needle = TemplateModel.normalizeMatchText(selector.contentDescContains);
            String hay = TemplateModel.normalizeMatchText(node.contentDesc);
            if (!hay.contains(needle)) {
                return false;
            }
        }
        return true;
    }

    private static String validatePredicates(TemplateModel.UiNode node, TemplateModel.Selector selector) {
        if (selector.requireVisible != null && node.visible != selector.requireVisible) {
            return "expected_visible_" + selector.requireVisible;
        }
        if (selector.requireEnabled != null && node.enabled != selector.requireEnabled) {
            return "expected_enabled_" + selector.requireEnabled;
        }
        if (selector.requireSelected != null && node.selected != selector.requireSelected) {
            return "expected_selected_" + selector.requireSelected;
        }
        if (selector.requireChecked != null && node.checked != selector.requireChecked) {
            return "expected_checked_" + selector.requireChecked;
        }
        if (!selector.subtitleContains.isEmpty()) {
            String needle = selector.subtitleContains.trim().toLowerCase(Locale.ROOT);
            if (!node.subtitle.toLowerCase(Locale.ROOT).contains(needle)) {
                return "subtitle_mismatch";
            }
        }
        return null;
    }

    static final class StudyNode {
        final String path;
        final String className;
        final String viewId;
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
        final boolean hasGroupMarker;
        final boolean piiRedacted;
        final String text;
        final String contentDesc;
        final String hint;
        final String stateDesc;

        StudyNode(
                String path,
                String className,
                String viewId,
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
                boolean hasGroupMarker,
                boolean piiRedacted,
                String text,
                String contentDesc,
                String hint,
                String stateDesc) {
            this.path = path;
            this.className = className;
            this.viewId = viewId;
            this.bounds = bounds;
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
            this.hasGroupMarker = hasGroupMarker;
            this.piiRedacted = piiRedacted;
            this.text = text;
            this.contentDesc = contentDesc;
            this.hint = hint;
            this.stateDesc = stateDesc;
        }

        String toJson() {
            StringBuilder suggested = new StringBuilder("{");
            boolean first = true;
            if (!viewId.isEmpty()) {
                suggested.append("\"view_id\":").append(TemplateModel.JsonUtil.quote(viewId));
                first = false;
            }
            if (!className.isEmpty()) {
                if (!first) suggested.append(',');
                suggested.append("\"class_name\":").append(TemplateModel.JsonUtil.quote(className));
                first = false;
            }
            if (!first) suggested.append(',');
            suggested.append("\"require_visible\":").append(visible).append('}');

            return "{\"path\":" + TemplateModel.JsonUtil.quote(path)
                + ",\"class\":" + TemplateModel.JsonUtil.quote(className)
                + ",\"viewId\":" + TemplateModel.JsonUtil.quote(viewId)
                + ",\"bounds\":" + TemplateModel.JsonUtil.intArray(bounds)
                + ",\"visible\":" + visible
                + ",\"enabled\":" + enabled
                + ",\"clickable\":" + clickable
                + ",\"longClickable\":" + longClickable
                + ",\"editable\":" + editable
                + ",\"checkable\":" + checkable
                + ",\"checked\":" + checked
                + ",\"selected\":" + selected
                + ",\"scrollable\":" + scrollable
                + ",\"password\":" + password
                + ",\"hasGroupMarker\":" + hasGroupMarker
                + ",\"piiRedacted\":" + piiRedacted
                + ",\"text\":" + TemplateModel.JsonUtil.quote(text)
                + ",\"description\":" + TemplateModel.JsonUtil.quote(contentDesc)
                + ",\"hint\":" + TemplateModel.JsonUtil.quote(hint)
                + ",\"stateDescription\":" + TemplateModel.JsonUtil.quote(stateDesc)
                + ",\"suggestedSelector\":" + suggested
                + "}";
        }
    }

    static final class StudyCapture {
        final String packageName;
        final String windowClass;
        final int displayId;
        final int windowId;
        final long capturedAtMs;
        final int totalScanned;
        final List<StudyNode> actionableNodes;

        StudyCapture(String packageName, String windowClass, int totalScanned, List<StudyNode> actionableNodes) {
            this(packageName, windowClass, 0, -1, 0L, totalScanned, actionableNodes);
        }

        StudyCapture(
                String packageName,
                String windowClass,
                int displayId,
                int windowId,
                long capturedAtMs,
                int totalScanned,
                List<StudyNode> actionableNodes) {
            this.packageName = TemplateModel.safe(packageName);
            this.windowClass = TemplateModel.safe(windowClass);
            this.displayId = displayId;
            this.windowId = windowId;
            this.capturedAtMs = capturedAtMs;
            this.totalScanned = totalScanned;
            this.actionableNodes = Collections.unmodifiableList(new ArrayList<>(actionableNodes));
        }

        String toJson() {
            StringBuilder nodesJson = new StringBuilder("[");
            for (int i = 0; i < actionableNodes.size(); i++) {
                if (i > 0) nodesJson.append(',');
                nodesJson.append(actionableNodes.get(i).toJson());
            }
            nodesJson.append(']');
            return "{\"ok\":true"
                + ",\"studyMode\":true"
                + ",\"piiRedacted\":true"
                + ",\"package\":" + TemplateModel.JsonUtil.quote(packageName)
                + ",\"windowClass\":" + TemplateModel.JsonUtil.quote(windowClass)
                + ",\"displayId\":" + displayId
                + ",\"windowId\":" + windowId
                + ",\"capturedAtMs\":" + capturedAtMs
                + ",\"totalScanned\":" + totalScanned
                + ",\"actionableCount\":" + actionableNodes.size()
                + ",\"nodes\":" + nodesJson
                + "}";
        }
    }

    /**
     * Produces a PII-redacted structural view for designing templates without guessing.
     * In messaging/notification apps or sensitive/editable/password nodes, free-form text
     * is ALWAYS replaced with "[redacted:len=N]".
     */
    static StudyCapture captureStudyTree(
            String packageName,
            String windowClass,
            List<TemplateModel.UiNode> rawNodes) {
        return captureStudyTree(packageName, windowClass, 0, -1, 0L, rawNodes);
    }

    static StudyCapture captureStudyTree(
            String packageName,
            String windowClass,
            int displayId,
            int windowId,
            long capturedAtMs,
            List<TemplateModel.UiNode> rawNodes) {
        String safePkg = TemplateModel.safe(packageName);
        boolean messagingPkg = isMessagingOrNotificationPackage(safePkg);
        // Keep messagingPkg referenced only via isSensitiveNode helpers; Study Mode always redacts text.
        List<StudyNode> out = new ArrayList<>();
        int scanned = rawNodes == null ? 0 : rawNodes.size();
        if (rawNodes != null) {
            for (TemplateModel.UiNode node : rawNodes) {
                if (node == null) continue;
                boolean actionable = node.clickable || node.longClickable || node.editable
                    || node.checkable || node.scrollable || !node.viewId.isEmpty();
                if (!actionable) continue;

                // Fail-closed redaction: redact ALL non-empty text fields in Study Mode across
                // every app package so short patient/user identifiers can never leak.
                String t = redactAlwaysIfPresent(node.text);
                String d = redactAlwaysIfPresent(node.contentDesc);
                String h = redactAlwaysIfPresent(node.hint);
                String s = redactAlwaysIfPresent(node.stateDesc);
                boolean didRedact = !t.equals(node.text) || !d.equals(node.contentDesc)
                    || !h.equals(node.hint) || !s.equals(node.stateDesc);

                out.add(new StudyNode(
                    node.path,
                    node.className,
                    node.viewId,
                    node.bounds,
                    node.visible,
                    node.enabled,
                    node.clickable,
                    node.longClickable,
                    node.editable,
                    node.checkable,
                    node.checked,
                    node.selected,
                    node.scrollable,
                    node.password,
                    node.hasGroupMarker,
                    didRedact,
                    t,
                    d,
                    h,
                    s
                ));
            }
        }
        return new StudyCapture(safePkg, windowClass, displayId, windowId, capturedAtMs, scanned, out);
    }

    static boolean isSensitiveNode(TemplateModel.UiNode node) {
        if (node == null) return true;
        if (node.password || node.editable) return true;
        String viewIdLower = node.viewId.toLowerCase(Locale.ROOT);
        for (String token : SENSITIVE_VIEW_ID_TOKENS) {
            if (viewIdLower.contains(token)) {
                return true;
            }
        }
        return isMessagingOrNotificationPackage(node.packageName);
    }

    private static boolean isMessagingOrNotificationPackage(String pkg) {
        String lower = TemplateModel.safe(pkg).toLowerCase(Locale.ROOT);
        if (lower.isEmpty()) return false;
        for (String msgPkg : MESSAGING_PACKAGES) {
            if (lower.startsWith(msgPkg)) return true;
        }
        return lower.contains("systemui");
    }

    private static String redactAlwaysIfPresent(String value) {
        String safeVal = TemplateModel.safe(value);
        if (safeVal.isEmpty()) return "";
        return "[redacted:len=" + safeVal.length() + "]";
    }
}
