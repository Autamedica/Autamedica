package com.autamedica.companion;

import android.os.Build;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;
import java.util.Locale;

/**
 * Pure metadata & action-name mapper for Android AccessibilityNodeInfo and AccessibilityWindowInfo.
 * Keeps semantic extraction unit-testable and SDK-guarded across API 26..35+.
 */
final class AccessibilityNodeInspector {
    private AccessibilityNodeInspector() {}

    static String windowTypeName(int type) {
        switch (type) {
            case AccessibilityWindowInfo.TYPE_APPLICATION:
                return "application";
            case AccessibilityWindowInfo.TYPE_INPUT_METHOD:
                return "input_method";
            case AccessibilityWindowInfo.TYPE_SYSTEM:
                return "system";
            case AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY:
                return "accessibility_overlay";
            case AccessibilityWindowInfo.TYPE_SPLIT_SCREEN_DIVIDER:
                return "split_screen_divider";
            default:
                if (Build.VERSION.SDK_INT >= 33 && type == AccessibilityWindowInfo.TYPE_MAGNIFICATION_OVERLAY) {
                    return "magnification_overlay";
                }
                return "other_" + type;
        }
    }

    static String mapActionName(int actionId) {
        if (actionId == AccessibilityNodeInfo.ACTION_CLICK) return "click";
        if (actionId == AccessibilityNodeInfo.ACTION_LONG_CLICK) return "long_click";
        if (actionId == AccessibilityNodeInfo.ACTION_FOCUS) return "focus";
        if (actionId == AccessibilityNodeInfo.ACTION_CLEAR_FOCUS) return "clear_focus";
        if (actionId == AccessibilityNodeInfo.ACTION_SELECT) return "select";
        if (actionId == AccessibilityNodeInfo.ACTION_CLEAR_SELECTION) return "clear_selection";
        if (actionId == AccessibilityNodeInfo.ACTION_COPY) return "copy";
        if (actionId == AccessibilityNodeInfo.ACTION_PASTE) return "paste";
        if (actionId == AccessibilityNodeInfo.ACTION_CUT) return "cut";
        if (actionId == AccessibilityNodeInfo.ACTION_SET_SELECTION) return "set_selection";
        if (actionId == AccessibilityNodeInfo.ACTION_EXPAND) return "expand";
        if (actionId == AccessibilityNodeInfo.ACTION_COLLAPSE) return "collapse";
        if (actionId == AccessibilityNodeInfo.ACTION_DISMISS) return "dismiss";
        if (actionId == AccessibilityNodeInfo.ACTION_SET_TEXT) return "set_text";
        if (actionId == AccessibilityNodeInfo.ACTION_SCROLL_FORWARD) return "scroll_forward";
        if (actionId == AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD) return "scroll_backward";
        if (actionId == android.R.id.accessibilityActionShowOnScreen) return "show_on_screen";
        if (actionId == android.R.id.accessibilityActionScrollToPosition) return "scroll_to_position";
        if (actionId == android.R.id.accessibilityActionScrollUp) return "scroll_up";
        if (actionId == android.R.id.accessibilityActionScrollDown) return "scroll_down";
        if (actionId == android.R.id.accessibilityActionScrollLeft) return "scroll_left";
        if (actionId == android.R.id.accessibilityActionScrollRight) return "scroll_right";
        if (actionId == android.R.id.accessibilityActionSetProgress) return "set_progress";
        if (actionId == android.R.id.accessibilityActionContextClick) return "context_click";
        if (Build.VERSION.SDK_INT >= 29) {
            if (actionId == android.R.id.accessibilityActionPageUp) return "page_up";
            if (actionId == android.R.id.accessibilityActionPageDown) return "page_down";
            if (actionId == android.R.id.accessibilityActionPageLeft) return "page_left";
            if (actionId == android.R.id.accessibilityActionPageRight) return "page_right";
        }
        if (Build.VERSION.SDK_INT >= 30) {
            if (actionId == android.R.id.accessibilityActionImeEnter) return "ime_enter";
            if (actionId == android.R.id.accessibilityActionPressAndHold) return "press_and_hold";
        }
        return "";
    }

    static int resolveActionId(String actionName) {
        if (actionName == null) return -1;
        switch (actionName.trim().toLowerCase(Locale.ROOT)) {
            case "click": return AccessibilityNodeInfo.ACTION_CLICK;
            case "long_click": return AccessibilityNodeInfo.ACTION_LONG_CLICK;
            case "focus": return AccessibilityNodeInfo.ACTION_FOCUS;
            case "clear_focus": return AccessibilityNodeInfo.ACTION_CLEAR_FOCUS;
            case "select": return AccessibilityNodeInfo.ACTION_SELECT;
            case "clear_selection": return AccessibilityNodeInfo.ACTION_CLEAR_SELECTION;
            case "copy": return AccessibilityNodeInfo.ACTION_COPY;
            case "paste": return AccessibilityNodeInfo.ACTION_PASTE;
            case "cut": return AccessibilityNodeInfo.ACTION_CUT;
            case "set_selection": return AccessibilityNodeInfo.ACTION_SET_SELECTION;
            case "expand": return AccessibilityNodeInfo.ACTION_EXPAND;
            case "collapse": return AccessibilityNodeInfo.ACTION_COLLAPSE;
            case "dismiss": return AccessibilityNodeInfo.ACTION_DISMISS;
            case "set_text": return AccessibilityNodeInfo.ACTION_SET_TEXT;
            case "scroll_forward": return AccessibilityNodeInfo.ACTION_SCROLL_FORWARD;
            case "scroll_backward": return AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD;
            case "show_on_screen": return android.R.id.accessibilityActionShowOnScreen;
            case "scroll_to_position": return android.R.id.accessibilityActionScrollToPosition;
            case "scroll_up": return android.R.id.accessibilityActionScrollUp;
            case "scroll_down": return android.R.id.accessibilityActionScrollDown;
            case "scroll_left": return android.R.id.accessibilityActionScrollLeft;
            case "scroll_right": return android.R.id.accessibilityActionScrollRight;
            case "set_progress": return android.R.id.accessibilityActionSetProgress;
            case "context_click": return android.R.id.accessibilityActionContextClick;
            case "page_up": return Build.VERSION.SDK_INT >= 29 ? android.R.id.accessibilityActionPageUp : -1;
            case "page_down": return Build.VERSION.SDK_INT >= 29 ? android.R.id.accessibilityActionPageDown : -1;
            case "page_left": return Build.VERSION.SDK_INT >= 29 ? android.R.id.accessibilityActionPageLeft : -1;
            case "page_right": return Build.VERSION.SDK_INT >= 29 ? android.R.id.accessibilityActionPageRight : -1;
            case "ime_enter": return Build.VERSION.SDK_INT >= 30 ? android.R.id.accessibilityActionImeEnter : -1;
            case "press_and_hold": return Build.VERSION.SDK_INT >= 30 ? android.R.id.accessibilityActionPressAndHold : -1;
            default: return -1;
        }
    }

    static boolean isActionWorthExporting(String name) {
        if (name == null || name.isEmpty()) return false;
        switch (name) {
            case "focus":
            case "clear_focus":
                return false;
            default:
                return true;
        }
    }

    static void enrichNodeJson(AccessibilityNodeInfo node, JSONObject item, boolean isPassword) throws Exception {
        if (node == null || item == null) return;
        if (!node.isVisibleToUser()) item.put("visible", false);
        if (node.isLongClickable()) item.put("longClickable", true);
        if (node.isDismissable()) item.put("dismissable", true);
        if (node.getWindowId() >= 0) item.put("windowId", node.getWindowId());

        if (Build.VERSION.SDK_INT >= 26 && node.isShowingHintText()) {
            item.put("showingHint", true);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            if (node.isHeading()) item.put("heading", true);
            String paneTitle = safe(node.getPaneTitle()).trim();
            if (!paneTitle.isEmpty()) item.put("paneTitle", paneTitle);
            String tooltip = safe(node.getTooltipText()).trim();
            if (!tooltip.isEmpty()) item.put("tooltip", tooltip);
        }
        if (!isPassword) {
            String err = safe(node.getError()).trim();
            if (!err.isEmpty()) item.put("error", err);
        }
        int live = node.getLiveRegion();
        if (live == View.ACCESSIBILITY_LIVE_REGION_POLITE) {
            item.put("liveRegion", "polite");
        } else if (live == View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE) {
            item.put("liveRegion", "assertive");
        }
        if (node.isEditable()) {
            int inputType = node.getInputType();
            if (inputType != 0) item.put("inputType", inputType);
            int maxLen = node.getMaxTextLength();
            if (maxLen > 0) item.put("maxTextLength", maxLen);
        }

        AccessibilityNodeInfo.RangeInfo range = node.getRangeInfo();
        if (range != null) {
            item.put("range", new JSONObject()
                .put("type", range.getType())
                .put("min", range.getMin())
                .put("max", range.getMax())
                .put("current", range.getCurrent()));
        }

        AccessibilityNodeInfo.CollectionInfo col = node.getCollectionInfo();
        if (col != null) {
            item.put("collection", new JSONObject()
                .put("rows", col.getRowCount())
                .put("cols", col.getColumnCount())
                .put("hierarchical", col.isHierarchical()));
        }

        AccessibilityNodeInfo.CollectionItemInfo itemInfo = node.getCollectionItemInfo();
        if (itemInfo != null) {
            JSONObject ci = new JSONObject()
                .put("row", itemInfo.getRowIndex())
                .put("col", itemInfo.getColumnIndex());
            if (itemInfo.getRowSpan() > 1) ci.put("rowSpan", itemInfo.getRowSpan());
            if (itemInfo.getColumnSpan() > 1) ci.put("colSpan", itemInfo.getColumnSpan());
            item.put("item", ci);
        }

        List<AccessibilityNodeInfo.AccessibilityAction> actionList = node.getActionList();
        if (actionList != null && !actionList.isEmpty()) {
            JSONArray stdActions = new JSONArray();
            JSONArray customActions = new JSONArray();
            for (AccessibilityNodeInfo.AccessibilityAction a : actionList) {
                if (a == null) continue;
                int id = a.getId();
                String mapped = mapActionName(id);
                if (!mapped.isEmpty()) {
                    if (isActionWorthExporting(mapped)) {
                        stdActions.put(mapped);
                    }
                } else {
                    String label = safe(a.getLabel()).trim();
                    if (!label.isEmpty()) {
                        customActions.put(new JSONObject().put("id", id).put("label", label));
                    }
                }
            }
            if (stdActions.length() > 0) item.put("actions", stdActions);
            if (customActions.length() > 0) item.put("customActions", customActions);
        }
    }

    static String safe(CharSequence value) {
        return value == null ? "" : value.toString();
    }
}
