package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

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

    private ElementSelectorResolver() {}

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

    private static boolean matchesLocator(TemplateModel.UiNode node, TemplateModel.Selector selector) {
        if (!selector.viewId.isEmpty() && !selector.viewId.equals(node.viewId)) {
            return false;
        }
        if (!selector.className.isEmpty() && !node.className.equalsIgnoreCase(selector.className)) {
            return false;
        }
        if (!selector.textEquals.isEmpty()) {
            if (!node.text.trim().equalsIgnoreCase(selector.textEquals.trim())) {
                return false;
            }
        }
        if (!selector.textContains.isEmpty()) {
            String needle = selector.textContains.trim().toLowerCase(Locale.ROOT);
            String hay = node.text.toLowerCase(Locale.ROOT);
            if (!hay.contains(needle)) {
                return false;
            }
        }
        if (!selector.contentDescContains.isEmpty()) {
            String needle = selector.contentDescContains.trim().toLowerCase(Locale.ROOT);
            String hay = node.contentDesc.toLowerCase(Locale.ROOT);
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
                + "}";
        }
    }

    static final class StudyCapture {
        final String packageName;
        final String windowClass;
        final int totalScanned;
        final List<StudyNode> actionableNodes;

        StudyCapture(String packageName, String windowClass, int totalScanned, List<StudyNode> actionableNodes) {
            this.packageName = TemplateModel.safe(packageName);
            this.windowClass = TemplateModel.safe(windowClass);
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
        String safePkg = TemplateModel.safe(packageName);
        boolean messagingPkg = isMessagingOrNotificationPackage(safePkg);
        List<StudyNode> out = new ArrayList<>();
        int scanned = rawNodes == null ? 0 : rawNodes.size();
        if (rawNodes != null) {
            for (TemplateModel.UiNode node : rawNodes) {
                if (node == null) continue;
                boolean actionable = node.clickable || node.longClickable || node.editable
                    || node.checkable || node.scrollable || !node.viewId.isEmpty();
                if (!actionable) continue;

                boolean redact = messagingPkg || isSensitiveNode(node);
                String t = redactTextIfNeeded(node.text, redact);
                String d = redactTextIfNeeded(node.contentDesc, redact);
                String h = redactTextIfNeeded(node.hint, redact);
                String s = redactTextIfNeeded(node.stateDesc, redact);
                boolean didRedact = redact || !t.equals(node.text) || !d.equals(node.contentDesc)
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
        return new StudyCapture(safePkg, windowClass, scanned, out);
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

    private static String redactTextIfNeeded(String value, boolean forceRedact) {
        String safeVal = TemplateModel.safe(value);
        if (safeVal.isEmpty()) return "";
        if (forceRedact || safeVal.length() > 32 || looksSensitiveLiteral(safeVal)) {
            return "[redacted:len=" + safeVal.length() + "]";
        }
        return safeVal;
    }

    private static boolean looksSensitiveLiteral(String value) {
        if (value.contains("@")) return true;
        int digits = 0;
        for (int i = 0; i < value.length(); i++) {
            if (Character.isDigit(value.charAt(i))) {
                digits++;
                if (digits >= 6) return true;
            }
        }
        return false;
    }
}
