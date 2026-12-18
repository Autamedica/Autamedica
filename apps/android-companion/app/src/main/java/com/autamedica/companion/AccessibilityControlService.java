package com.autamedica.companion;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.app.KeyguardManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.ColorSpace;
import android.graphics.Path;
import android.graphics.Rect;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Base64;
import android.view.Display;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Full-capability Android AccessibilityService for Autamedica Companion v0.9.0.
 *
 * Decoupled from LocalControlServer lifecycle (hosted by CompanionBridgeHost / CompanionRuntimeService)
 * and enriched with multi-window perception, full Compose/Material3 node metadata, native
 * AccessibilityNodeInfo actions, SoftKeyboardController, multi-display gestures, and read-only
 * passive native UI gate detection.
 */
public final class AccessibilityControlService extends AccessibilityService {
    private static volatile AccessibilityControlService instance;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final CompanionEventBus eventBus = CompanionEventBus.shared();
    private final SnapshotRegistry snapshotRegistry = new SnapshotRegistry();
    private final ExecutorService screenshotExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "autamedica-screenshot-enc");
        t.setDaemon(true);
        return t;
    });
    private volatile CachedScreenshot lastScreenshot;
    private volatile boolean keyboardModeModified;

    static final class ScreenshotPayload {
        final byte[] bytes;
        final String contentType;
        final int width;
        final int height;
        final int sourceWidth;
        final int sourceHeight;
        final boolean cached;
        final long generation;

        ScreenshotPayload(byte[] bytes, String contentType, int width, int height,
                          int sourceWidth, int sourceHeight, boolean cached, long generation) {
            this.bytes = bytes;
            this.contentType = contentType;
            this.width = width;
            this.height = height;
            this.sourceWidth = sourceWidth;
            this.sourceHeight = sourceHeight;
            this.cached = cached;
            this.generation = generation;
        }
    }

    private static final class CachedScreenshot {
        final String cacheKey;
        final long generation;
        final long capturedAtMs;
        final ScreenshotPayload payload;

        CachedScreenshot(String cacheKey, long generation, long capturedAtMs, ScreenshotPayload payload) {
            this.cacheKey = cacheKey;
            this.generation = generation;
            this.capturedAtMs = capturedAtMs;
            this.payload = payload;
        }
    }

    static final class ActionResult {
        final boolean ok;
        final String reason;
        final String message;
        final JSONObject data;

        private ActionResult(boolean ok, String reason, String message, JSONObject data) {
            this.ok = ok;
            this.reason = reason == null ? "" : reason;
            this.message = message == null ? "" : message;
            this.data = data;
        }

        static ActionResult success() {
            return new ActionResult(true, "", "", null);
        }

        static ActionResult success(JSONObject data) {
            return new ActionResult(true, "", "", data);
        }

        static ActionResult fail(String reason, String message) {
            return new ActionResult(false, reason, message, null);
        }

        static ActionResult fail(String reason, String message, JSONObject data) {
            return new ActionResult(false, reason, message, data);
        }

        JSONObject toJson(long currentGeneration) throws Exception {
            JSONObject out = data == null ? new JSONObject() : new JSONObject(data.toString());
            out.put("ok", ok);
            out.put("currentGeneration", currentGeneration);
            if (!ok) {
                if (!reason.isEmpty()) out.put("reason", reason);
                out.put("error", message.isEmpty() ? (reason.isEmpty() ? "action_failed" : reason) : message);
            }
            return out;
        }
    }

    public static boolean isConnected() {
        return instance != null;
    }

    static AccessibilityControlService getInstance() {
        return instance;
    }

    CompanionEventBus getEventBus() {
        return eventBus;
    }

    SnapshotRegistry getSnapshotRegistry() {
        return snapshotRegistry;
    }

    @Override public void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        CompanionBridgeHost.ensureStarted(this);
        CompanionRuntimeService.clearAccessibilityAlert(this);
        eventBus.record("accessibility_connected", getPackageName(), "", false);
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null) return;
        int type = event.getEventType();
        String pkg = safe(event.getPackageName());

        // Track window stack changes (dialogs, BottomSheets, IME open/close) BEFORE IME filtering
        if (type == AccessibilityEvent.TYPE_WINDOWS_CHANGED) {
            eventBus.record("windows_changed", pkg, "", true);
            return;
        }
        if (isImePackage(pkg)) return;

        // Forward structural concurrency signals ONLY (type, package, className, displayId — zero PII/text).
        if (type == AccessibilityEvent.TYPE_VIEW_CLICKED) {
            recordStudyEventIfActive(event, "CLICK", pkg);
            int eventDisplayId = resolveEventDisplayId(event, type);
            TemplateFlowCoordinator.shared().onAccessibilityEvent(
                FlowConcurrencyGuard.EVENT_TYPE_VIEW_CLICKED, pkg, safe(event.getClassName()), eventDisplayId);
            return;
        }
        if (type == AccessibilityEvent.TYPE_VIEW_LONG_CLICKED) {
            recordStudyEventIfActive(event, "LONG_CLICK", pkg);
            return;
        }
        if (type == AccessibilityEvent.TYPE_TOUCH_INTERACTION_START) {
            int eventDisplayId = resolveEventDisplayId(event, type);
            TemplateFlowCoordinator.shared().onAccessibilityEvent(
                FlowConcurrencyGuard.EVENT_TYPE_TOUCH_INTERACTION_START, pkg, safe(event.getClassName()), eventDisplayId);
            return;
        }

        if (type == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            String winCls = safe(event.getClassName());
            lastWindowClass = winCls;
            int eventDisplayId = resolveEventDisplayId(event, type);
            TemplateFlowCoordinator.shared().onAccessibilityEvent(
                FlowConcurrencyGuard.EVENT_TYPE_WINDOW_STATE_CHANGED, pkg, winCls, eventDisplayId);
            eventBus.record("window_state_changed", pkg, winCls, true);
        } else if (type == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            eventBus.recordContentChanged(pkg);
        } else if (type == AccessibilityEvent.TYPE_VIEW_SCROLLED) {
            // Non-gesture scroll/content events never count as human interaction (#1103 Req. 3).
            recordStudyEventIfActive(event, "SCROLL", pkg);
            eventBus.record("view_scrolled", pkg, safe(event.getClassName()), true);
        } else if (type == AccessibilityEvent.TYPE_ANNOUNCEMENT) {
            if (!event.isPassword()) {
                String txt = joinEventTexts(event);
                if (!txt.isEmpty()) {
                    eventBus.record("announcement", pkg, txt, false);
                }
            }
        } else if (type == AccessibilityEvent.TYPE_VIEW_FOCUSED) {
            String detail = safe(event.getClassName());
            if (!event.isPassword()) {
                String txt = joinEventTexts(event);
                if (!txt.isEmpty()) detail = detail + ": " + txt;
            }
            eventBus.record("view_focused", pkg, detail, false);
        } else if (type == AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED) {
            recordStudyEventIfActive(event, "TEXT_CHANGED", pkg);
            if (!event.isPassword()) {
                eventBus.record("text_changed", pkg, joinEventTexts(event), true);
            }
        } else if (type == AccessibilityEvent.TYPE_NOTIFICATION_STATE_CHANGED) {
            if (!event.isPassword()) {
                String txt = joinEventTexts(event);
                if (!txt.isEmpty()) {
                    eventBus.record("toast", pkg, txt, false);
                }
            }
        }
    }

    private static void recordStudyEventIfActive(AccessibilityEvent event, String action, String pkg) {
        if (event == null || !TemplateFlowCoordinator.shared().isStudySessionActive()) return;
        String cls = safe(event.getClassName());
        String viewId = "";
        int[] bounds = new int[]{0, 0, 0, 0};
        int textLen = 0;
        int descLen = 0;
        if (!event.isPassword()) {
            CharSequence cd = event.getContentDescription();
            if (cd != null) descLen = cd.length();
            List<CharSequence> texts = event.getText();
            if (texts != null) {
                for (CharSequence t : texts) {
                    if (t != null) textLen += t.length();
                }
            }
        }
        AccessibilityNodeInfo src = null;
        try {
            src = event.getSource();
            if (src != null) {
                if (src.getViewIdResourceName() != null) {
                    viewId = src.getViewIdResourceName();
                }
                if (cls.isEmpty() && src.getClassName() != null) {
                    cls = safe(src.getClassName());
                }
                Rect r = new Rect();
                src.getBoundsInScreen(r);
                bounds = new int[]{r.left, r.top, r.right, r.bottom};
                if (!src.isPassword() && !event.isPassword()) {
                    if (textLen == 0 && src.getText() != null) {
                        textLen = src.getText().length();
                    }
                    if (descLen == 0 && src.getContentDescription() != null) {
                        descLen = src.getContentDescription().length();
                    }
                }
            }
        } catch (Throwable ignored) {
            // Never disrupt accessibility delivery on transient recycled nodes.
        } finally {
            if (src != null) {
                try { src.recycle(); } catch (Throwable ignored) {}
            }
        }
        TemplateFlowCoordinator.shared().onStudyUserAction(action, pkg, cls, viewId, bounds, textLen, descLen);
    }

    private static String joinEventTexts(AccessibilityEvent event) {
        StringBuilder sb = new StringBuilder();
        List<CharSequence> texts = event.getText();
        if (texts != null) {
            for (CharSequence t : texts) {
                if (t != null && t.length() > 0) {
                    if (sb.length() > 0) sb.append(" ");
                    sb.append(t);
                }
            }
        }
        return sb.toString().trim();
    }

    private int resolveDisplayIdForWindowId(int windowId) {
        if (windowId <= 0) return FlowConcurrencyGuard.UNKNOWN_DISPLAY_ID;
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                android.util.SparseArray<List<AccessibilityWindowInfo>> all = getWindowsOnAllDisplays();
                if (all != null) {
                    for (int i = 0; i < all.size(); i++) {
                        int dispId = all.keyAt(i);
                        List<AccessibilityWindowInfo> wins = all.valueAt(i);
                        if (wins == null) continue;
                        for (AccessibilityWindowInfo win : wins) {
                            if (win != null && win.getId() == windowId) {
                                int wd = win.getDisplayId();
                                return wd >= 0 ? wd : dispId;
                            }
                        }
                    }
                }
            } else {
                List<AccessibilityWindowInfo> wins = getWindows();
                if (wins != null) {
                    for (AccessibilityWindowInfo win : wins) {
                        if (win != null && win.getId() == windowId) {
                            return Display.DEFAULT_DISPLAY;
                        }
                    }
                }
            }
        } catch (Throwable ignored) {
            // Fail closed as unknown display.
        }
        return FlowConcurrencyGuard.UNKNOWN_DISPLAY_ID;
    }

    private int resolveEventDisplayId(AccessibilityEvent event, int eventType) {
        if (event == null) return FlowConcurrencyGuard.UNKNOWN_DISPLAY_ID;
        if (Build.VERSION.SDK_INT >= 30) {
            AccessibilityNodeInfo src = null;
            AccessibilityWindowInfo win = null;
            try {
                src = event.getSource();
                if (src != null) {
                    win = src.getWindow();
                    if (win != null) {
                        int d = win.getDisplayId();
                        if (d >= 0) return d;
                    }
                }
            } catch (Throwable ignored) {
                // Fall back to windowId lookup.
            } finally {
                if (win != null) {
                    try { win.recycle(); } catch (Throwable ignored) {}
                }
                if (src != null) {
                    try { src.recycle(); } catch (Throwable ignored) {}
                }
            }
        }
        int windowId = event.getWindowId();
        if (windowId > 0) {
            int resolved = resolveDisplayIdForWindowId(windowId);
            if (resolved != FlowConcurrencyGuard.UNKNOWN_DISPLAY_ID) {
                return resolved;
            }
        }
        if (eventType == AccessibilityEvent.TYPE_TOUCH_INTERACTION_START) {
            return Display.DEFAULT_DISPLAY;
        }
        return FlowConcurrencyGuard.UNKNOWN_DISPLAY_ID;
    }

    private volatile FlowOverlayController flowOverlay;
    private volatile String lastWindowClass = "";

    @Override public void onInterrupt() {
        hideFlowOverlay();
    }

    @Override public void onDestroy() {
        hideFlowOverlay();
        if (keyboardModeModified) {
            try {
                getSoftKeyboardController().setShowMode(SHOW_MODE_AUTO);
            } catch (Exception ignored) {}
            keyboardModeModified = false;
        }
        screenshotExecutor.shutdownNow();
        lastScreenshot = null;
        snapshotRegistry.clear();
        if (instance == this) instance = null;
        eventBus.record("accessibility_disconnected", getPackageName(), "", false);
        // Do NOT stop CompanionBridgeHost if FGS is still running: notify user to re-enable A11y!
        if (CompanionRuntimeService.isRunning()) {
            CompanionRuntimeService.notifyAccessibilityUnbound(this);
        } else {
            CompanionBridgeHost.stopIfIdle();
        }
        super.onDestroy();
    }

    <T> T onMain(Callable<T> work) throws Exception {
        if (Looper.myLooper() == Looper.getMainLooper()) return work.call();
        CompletableFuture<T> future = new CompletableFuture<>();
        mainHandler.post(() -> {
            try { future.complete(work.call()); }
            catch (Throwable error) { future.completeExceptionally(error); }
        });
        return future.get(8, TimeUnit.SECONDS);
    }

    private static final int MAX_TREE_DEPTH = 48;
    private static final int MAX_TREE_NODES = 1600;
    private static final int MAX_COMPACT_DEPTH = 64;
    private static final int MAX_COMPACT_SCAN = 4000;
    private static final int MAX_COMPACT_ELEMENTS = 400;
    private static final long SCREENSHOT_CACHE_TTL_MS = 2500L;

    private List<AccessibilityWindowInfo> windowsForDisplay(int displayId) {
        int target = Math.max(Display.DEFAULT_DISPLAY, displayId);
        if (Build.VERSION.SDK_INT >= 30) {
            android.util.SparseArray<List<AccessibilityWindowInfo>> all = getWindowsOnAllDisplays();
            if (all != null) {
                List<AccessibilityWindowInfo> list = all.get(target);
                if (list != null) return list;
            }
        }
        if (target == Display.DEFAULT_DISPLAY) {
            List<AccessibilityWindowInfo> list = getWindows();
            return list == null ? Collections.emptyList() : list;
        }
        return Collections.emptyList();
    }

    JSONObject listWindows(int displayId) throws Exception {
        final int targetDisplay = Math.max(Display.DEFAULT_DISPLAY, displayId);
        return onMain(() -> {
            List<AccessibilityWindowInfo> wins = windowsForDisplay(targetDisplay);
            JSONArray arr = new JSONArray();
            boolean imeVisible = false;
            JSONArray imeBounds = null;
            int activeWindowId = -1;

            for (AccessibilityWindowInfo win : wins) {
                if (win == null) continue;
                Rect r = new Rect();
                win.getBoundsInScreen(r);
                int type = win.getType();
                if (type == AccessibilityWindowInfo.TYPE_INPUT_METHOD && r.width() > 0 && r.height() > 0) {
                    imeVisible = true;
                    imeBounds = new JSONArray().put(r.left).put(r.top).put(r.right).put(r.bottom);
                }
                if (win.isActive() && type == AccessibilityWindowInfo.TYPE_APPLICATION) {
                    activeWindowId = win.getId();
                }

                JSONObject wObj = new JSONObject();
                wObj.put("windowId", win.getId());
                wObj.put("displayId", Build.VERSION.SDK_INT >= 30 ? win.getDisplayId() : targetDisplay);
                wObj.put("type", AccessibilityNodeInspector.windowTypeName(type));
                wObj.put("layer", win.getLayer());
                wObj.put("focused", win.isFocused());
                wObj.put("active", win.isActive());
                if (Build.VERSION.SDK_INT >= 26) {
                    wObj.put("inPictureInPicture", win.isInPictureInPictureMode());
                }
                String title = safe(win.getTitle()).trim();
                if (!title.isEmpty()) wObj.put("title", title);
                wObj.put("bounds", new JSONArray().put(r.left).put(r.top).put(r.right).put(r.bottom));

                AccessibilityNodeInfo root = win.getRoot();
                if (root != null) {
                    wObj.put("package", safe(root.getPackageName()));
                    wObj.put("childCount", root.getChildCount());
                    root.recycle();
                } else {
                    wObj.put("package", "");
                    wObj.put("childCount", 0);
                }
                arr.put(wObj);
            }

            JSONObject out = new JSONObject();
            out.put("ok", true);
            out.put("displayId", targetDisplay);
            out.put("windowCount", arr.length());
            out.put("activeWindowId", activeWindowId);
            out.put("imeVisible", imeVisible);
            if (imeBounds != null) out.put("imeBounds", imeBounds);
            out.put("windows", arr);
            return out;
        });
    }

    private AccessibilityNodeInfo resolveRootForTarget(int displayId, int windowId) {
        if (windowId > 0) {
            List<AccessibilityWindowInfo> wins = windowsForDisplay(displayId);
            for (AccessibilityWindowInfo win : wins) {
                if (win != null && win.getId() == windowId) {
                    return win.getRoot();
                }
            }
            return null;
        }
        return resolveRootForDisplay(displayId);
    }

    private AccessibilityNodeInfo resolveRootForDisplay(int displayId) {
        if (displayId <= Display.DEFAULT_DISPLAY) {
            return resolveActiveRoot();
        }
        List<AccessibilityWindowInfo> windows = windowsForDisplay(displayId);
        return pickBestApplicationRoot(windows);
    }

    private AccessibilityNodeInfo pickBestApplicationRoot(List<AccessibilityWindowInfo> windows) {
        AccessibilityNodeInfo best = null;
        int bestScore = -1;
        if (windows != null) {
            for (AccessibilityWindowInfo win : windows) {
                if (win == null || win.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
                AccessibilityNodeInfo root = win.getRoot();
                if (root == null) continue;
                if (isImePackage(root.getPackageName())) {
                    root.recycle();
                    continue;
                }
                int score = (win.isFocused() ? 2000 : 0)
                    + (win.isActive() ? 1000 : 0)
                    + Math.min(win.getLayer() * 20, 400)
                    + Math.min(root.getChildCount(), 100);
                if (score > bestScore) {
                    if (best != null) best.recycle();
                    best = root;
                    bestScore = score;
                } else {
                    root.recycle();
                }
            }
        }
        return best;
    }

    private AccessibilityNodeInfo resolveActiveRoot() {
        AccessibilityNodeInfo active = getRootInActiveWindow();
        if (active != null && active.getChildCount() > 0 && !isImePackage(active.getPackageName())) {
            return active;
        }
        AccessibilityNodeInfo best = pickBestApplicationRoot(getWindows());
        if (best != null) {
            if (active != null) active.recycle();
            return best;
        }
        return active;
    }

    private static boolean isImePackage(CharSequence pkg) {
        if (pkg == null) return false;
        String s = pkg.toString().toLowerCase(Locale.ROOT);
        return s.contains("inputmethod") || s.contains("keyboard") || s.contains("gboard") || s.contains("swiftkey");
    }

    String getActivePackageOnDisplay(int displayId) throws Exception {
        return onMain(() -> activePackageOnMain(displayId, -1));
    }

    String getActivePackageOnTarget(int displayId, int windowId) throws Exception {
        return onMain(() -> activePackageOnMain(displayId, windowId));
    }

    String getActiveWindowSignatureOnTarget(int displayId, int windowId) throws Exception {
        return onMain(() -> {
            AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
            if (root == null) return "";
            try {
                return safe(root.getPackageName()) + "#" + root.getWindowId() + "#" + lastWindowClass;
            } finally {
                root.recycle();
            }
        });
    }

    private String activePackageOnMain(int displayId, int windowId) {
        AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
        if (root == null) return "";
        try {
            return safe(root.getPackageName());
        } finally {
            root.recycle();
        }
    }

    private String activePackageOnMain() {
        return activePackageOnMain(Display.DEFAULT_DISPLAY, -1);
    }

    String getActivePackage() throws Exception {
        return onMain(this::activePackageOnMain);
    }

    ActionResult checkPackageGuardOnMain(String expectedPackage, int displayId, int windowId) throws Exception {
        if (expectedPackage == null || expectedPackage.trim().isEmpty()) return null;
        String expected = expectedPackage.trim();
        String actual = activePackageOnMain(displayId, windowId);
        if (!expected.equals(actual)) {
            JSONObject data = new JSONObject();
            data.put("expectedPackage", expected);
            data.put("actualPackage", actual);
            data.put("displayId", Math.max(0, displayId));
            return ActionResult.fail(
                "package_mismatch",
                "Expected foreground package '" + expected + "' but active package is '" + actual + "'",
                data
            );
        }
        return null;
    }

    ActionResult checkPackageGuardOnMain(String expectedPackage) throws Exception {
        return checkPackageGuardOnMain(expectedPackage, Display.DEFAULT_DISPLAY, -1);
    }

    ActionResult checkPackageGuard(String expectedPackage, int displayId, int windowId) throws Exception {
        if (expectedPackage == null || expectedPackage.trim().isEmpty()) return null;
        return onMain(() -> checkPackageGuardOnMain(expectedPackage, displayId, windowId));
    }

    ActionResult checkPackageGuard(String expectedPackage) throws Exception {
        return checkPackageGuard(expectedPackage, Display.DEFAULT_DISPLAY, -1);
    }

    JSONObject getUiTree() throws Exception {
        return getUiTree(Display.DEFAULT_DISPLAY, -1);
    }

    JSONObject getUiTree(int displayId) throws Exception {
        return getUiTree(displayId, -1);
    }

    JSONObject getUiTree(int displayId, int windowId) throws Exception {
        final int targetDisplay = Math.max(Display.DEFAULT_DISPLAY, displayId);
        return onMain(() -> {
            JSONObject result = new JSONObject();
            result.put("displayId", targetDisplay);
            if (windowId > 0) result.put("windowId", windowId);
            AccessibilityNodeInfo root = resolveRootForTarget(targetDisplay, windowId);
            if (root == null) {
                result.put("available", false);
                result.put("generation", eventBus.getGeneration());
                result.put("nodes", new JSONArray());
                return result;
            }
            Counter counter = new Counter();
            result.put("available", true);
            result.put("package", safe(root.getPackageName()));
            result.put("windowId", root.getWindowId());
            result.put("generation", eventBus.getGeneration());
            result.put("root", serializeNode(root, "0", 0, counter));
            result.put("nodeCount", counter.value);
            root.recycle();
            return result;
        });
    }

    JSONObject getCompactUi() throws Exception {
        return getCompactUi(Display.DEFAULT_DISPLAY, false, false, false, -1);
    }

    JSONObject getCompactUi(int displayId) throws Exception {
        return getCompactUi(displayId, false, false, false, -1);
    }

    JSONObject getCompactUi(int displayId, boolean viewportOnly) throws Exception {
        return getCompactUi(displayId, viewportOnly, false, false, -1);
    }

    JSONObject getCompactUi(
            int displayId,
            boolean viewportOnly,
            boolean visibleOnly,
            boolean allWindows,
            int windowId) throws Exception {
        final int targetDisplay = Math.max(Display.DEFAULT_DISPLAY, displayId);
        return onMain(() -> {
            JSONObject result = new JSONObject();
            result.put("displayId", targetDisplay);
            long generation = eventBus.getGeneration();
            JSONArray elements = new JSONArray();
            List<SnapshotRegistry.NodeEntry> entries = new ArrayList<>();
            Counter scanned = new Counter();

            if (allWindows && windowId <= 0) {
                List<AccessibilityWindowInfo> wins = new ArrayList<>(windowsForDisplay(targetDisplay));
                // Top-most layer first so dialogs / BottomSheets / DropdownMenus appear first
                Collections.sort(wins, Comparator.comparingInt(AccessibilityWindowInfo::getLayer).reversed());
                String primaryPkg = "";
                Rect primaryBounds = new Rect();
                JSONArray windowSummaries = new JSONArray();
                boolean imeVisible = false;

                for (AccessibilityWindowInfo win : wins) {
                    if (win == null) continue;
                    int wType = win.getType();
                    Rect wBounds = new Rect();
                    win.getBoundsInScreen(wBounds);
                    if (wType == AccessibilityWindowInfo.TYPE_INPUT_METHOD && wBounds.width() > 0 && wBounds.height() > 0) {
                        imeVisible = true;
                        continue;
                    }
                    if (wType != AccessibilityWindowInfo.TYPE_APPLICATION
                            && wType != AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY) {
                        continue;
                    }
                    AccessibilityNodeInfo root = win.getRoot();
                    if (root == null) continue;
                    try {
                        String wPkg = safe(root.getPackageName());
                        if (isImePackage(wPkg)) continue;
                        if (primaryPkg.isEmpty() && win.isFocused()) {
                            primaryPkg = wPkg;
                            root.getBoundsInScreen(primaryBounds);
                        } else if (primaryPkg.isEmpty()) {
                            primaryPkg = wPkg;
                            root.getBoundsInScreen(primaryBounds);
                        }
                        int beforeCount = elements.length();
                        Rect viewport = (viewportOnly && wBounds.width() > 0 && wBounds.height() > 0) ? wBounds : null;
                        collectCompactNodes(root, "0", 0, scanned, elements, entries, viewport, visibleOnly, win.getId());
                        windowSummaries.put(new JSONObject()
                            .put("windowId", win.getId())
                            .put("package", wPkg)
                            .put("type", AccessibilityNodeInspector.windowTypeName(wType))
                            .put("title", safe(win.getTitle()).trim())
                            .put("layer", win.getLayer())
                            .put("focused", win.isFocused())
                            .put("elementCount", elements.length() - beforeCount));
                    } finally {
                        root.recycle();
                    }
                }
                if (windowSummaries.length() == 0) {
                    result.put("available", false);
                    result.put("generation", generation);
                    result.put("elements", elements);
                    return result;
                }
                SnapshotRegistry.Snapshot snapshot = snapshotRegistry.record(primaryPkg, generation, targetDisplay, -1, entries);
                result.put("available", true);
                result.put("allWindows", true);
                result.put("imeVisible", imeVisible);
                result.put("windows", windowSummaries);
                result.put("snapshotId", snapshot.snapshotId);
                result.put("generation", snapshot.generation);
                result.put("capturedAtMs", snapshot.capturedAtMs);
                result.put("package", primaryPkg);
                result.put("viewportOnly", viewportOnly);
                result.put("visibleOnly", visibleOnly);
                result.put("bounds", new JSONArray().put(primaryBounds.left).put(primaryBounds.top).put(primaryBounds.right).put(primaryBounds.bottom));
                result.put("scannedCount", scanned.value);
                result.put("elementCount", elements.length());
                result.put("elements", elements);
                return result;
            }

            AccessibilityNodeInfo root = resolveRootForTarget(targetDisplay, windowId);
            if (root == null) {
                result.put("available", false);
                result.put("generation", generation);
                result.put("elements", elements);
                return result;
            }
            try {
                String pkg = safe(root.getPackageName());
                int resolvedWinId = root.getWindowId();
                Rect rootBounds = new Rect();
                root.getBoundsInScreen(rootBounds);
                Rect viewport = (viewportOnly && rootBounds.width() > 0 && rootBounds.height() > 0) ? rootBounds : null;
                collectCompactNodes(root, "0", 0, scanned, elements, entries, viewport, visibleOnly, resolvedWinId);
                SnapshotRegistry.Snapshot snapshot = snapshotRegistry.record(pkg, generation, targetDisplay, resolvedWinId, entries);
                result.put("available", true);
                result.put("snapshotId", snapshot.snapshotId);
                result.put("windowId", resolvedWinId);
                result.put("generation", snapshot.generation);
                result.put("capturedAtMs", snapshot.capturedAtMs);
                result.put("package", pkg);
                result.put("viewportOnly", viewportOnly);
                result.put("visibleOnly", visibleOnly);
                result.put("bounds", new JSONArray().put(rootBounds.left).put(rootBounds.top).put(rootBounds.right).put(rootBounds.bottom));
                result.put("scannedCount", scanned.value);
                result.put("elementCount", elements.length());
                result.put("elements", elements);
                return result;
            } finally {
                root.recycle();
            }
        });
    }

    private void collectCompactNodes(
            AccessibilityNodeInfo node,
            String path,
            int depth,
            Counter scanned,
            JSONArray out,
            List<SnapshotRegistry.NodeEntry> entries,
            Rect viewport,
            boolean visibleOnly,
            int windowId) throws Exception {
        if (node == null || depth > MAX_COMPACT_DEPTH || scanned.value >= MAX_COMPACT_SCAN || out.length() >= MAX_COMPACT_ELEMENTS) {
            return;
        }
        scanned.value++;
        boolean isPassword = node.isPassword();
        boolean visible = node.isVisibleToUser();
        String text = isPassword ? "[redacted]" : safe(node.getText()).trim();
        String desc = isPassword ? "" : safe(node.getContentDescription()).trim();
        String hint = isPassword ? "" : safe(node.getHintText()).trim();
        String stateDesc = (Build.VERSION.SDK_INT >= 30 && !isPassword) ? safe(node.getStateDescription()).trim() : "";
        String err = isPassword ? "" : safe(node.getError()).trim();
        String paneTitle = Build.VERSION.SDK_INT >= 28 ? safe(node.getPaneTitle()).trim() : "";
        boolean clickable = node.isClickable();
        boolean editable = node.isEditable();
        boolean checkable = node.isCheckable();
        boolean scrollable = node.isScrollable();

        boolean meaningful = !text.isEmpty() || !desc.isEmpty() || !hint.isEmpty()
            || !stateDesc.isEmpty() || !err.isEmpty() || !paneTitle.isEmpty()
            || clickable || editable || checkable || scrollable
            || node.getRangeInfo() != null;

        if (meaningful && (!visibleOnly || visible)) {
            Rect bounds = new Rect();
            node.getBoundsInScreen(bounds);
            boolean insideViewport = viewport == null
                || (bounds.right > viewport.left && bounds.left < viewport.right
                    && bounds.bottom > viewport.top && bounds.top < viewport.bottom);
            if (insideViewport) {
                String ref = "e" + (out.length() + 1);
                String cls = simpleClassName(node.getClassName());
                String viewId = safe(node.getViewIdResourceName());
                int effectiveWinId = node.getWindowId() >= 0 ? node.getWindowId() : windowId;

                JSONObject item = new JSONObject();
                item.put("ref", ref);
                item.put("path", path);
                item.put("class", cls);
                if (!text.isEmpty()) item.put("text", text);
                if (!desc.isEmpty()) item.put("description", desc);
                if (!hint.isEmpty()) item.put("hint", hint);
                if (!stateDesc.isEmpty()) item.put("stateDescription", stateDesc);
                if (!viewId.isEmpty()) item.put("viewId", viewId);
                if (clickable) item.put("clickable", true);
                if (editable) item.put("editable", true);
                if (checkable) {
                    item.put("checkable", true);
                    item.put("checked", node.isChecked());
                }
                if (scrollable) item.put("scrollable", true);
                if (node.isFocused()) item.put("focused", true);
                if (node.isSelected()) item.put("selected", true);
                if (!node.isEnabled()) item.put("enabled", false);
                if (isPassword) item.put("password", true);
                AccessibilityNodeInspector.enrichNodeJson(node, item, isPassword);
                item.put("bounds", new JSONArray().put(bounds.left).put(bounds.top).put(bounds.right).put(bounds.bottom));
                out.put(item);

                entries.add(new SnapshotRegistry.NodeEntry(
                    ref, path, cls, viewId, text, desc, hint,
                    new int[]{bounds.left, bounds.top, bounds.right, bounds.bottom},
                    clickable, editable, scrollable, effectiveWinId
                ));
            }
        }

        if (depth < MAX_COMPACT_DEPTH) {
            int childCount = node.getChildCount();
            for (int i = 0; i < childCount && scanned.value < MAX_COMPACT_SCAN && out.length() < MAX_COMPACT_ELEMENTS; i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    collectCompactNodes(child, path + "." + i, depth + 1, scanned, out, entries, viewport, visibleOnly, windowId);
                    child.recycle();
                }
            }
        }
    }

    private JSONObject serializeNode(AccessibilityNodeInfo node, String path, int depth, Counter counter) throws Exception {
        JSONObject item = new JSONObject();
        counter.value++;
        boolean isPassword = node.isPassword();
        item.put("path", path);
        item.put("class", safe(node.getClassName()));
        item.put("text", isPassword ? "[redacted]" : safe(node.getText()));
        item.put("description", isPassword ? "" : safe(node.getContentDescription()));
        item.put("hint", isPassword ? "" : safe(node.getHintText()));
        item.put("stateDescription", (Build.VERSION.SDK_INT >= 30 && !isPassword) ? safe(node.getStateDescription()) : "");
        item.put("viewId", safe(node.getViewIdResourceName()));
        item.put("clickable", node.isClickable());
        item.put("editable", node.isEditable());
        item.put("checkable", node.isCheckable());
        item.put("checked", node.isChecked());
        item.put("scrollable", node.isScrollable());
        item.put("enabled", node.isEnabled());
        item.put("focused", node.isFocused());
        item.put("selected", node.isSelected());
        item.put("password", isPassword);
        AccessibilityNodeInspector.enrichNodeJson(node, item, isPassword);
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        item.put("bounds", new JSONArray().put(bounds.left).put(bounds.top).put(bounds.right).put(bounds.bottom));

        JSONArray children = new JSONArray();
        if (depth < MAX_TREE_DEPTH && counter.value < MAX_TREE_NODES) {
            for (int i = 0; i < node.getChildCount() && counter.value < MAX_TREE_NODES; i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    children.put(serializeNode(child, path + "." + i, depth + 1, counter));
                    child.recycle();
                }
            }
        }
        item.put("children", children);
        return item;
    }

    private static String simpleClassName(CharSequence raw) {
        String cls = safe(raw);
        int dot = cls.lastIndexOf('.');
        return dot >= 0 ? cls.substring(dot + 1) : cls;
    }

    private static String safe(CharSequence value) {
        return value == null ? "" : value.toString();
    }

    private static final class Counter { int value = 0; }

    private static final class ResolvedTarget {
        final AccessibilityNodeInfo node;
        final SnapshotRegistry.NodeEntry entry;
        final ActionResult error;
        final boolean healed;
        final int displayId;

        ResolvedTarget(AccessibilityNodeInfo node, SnapshotRegistry.NodeEntry entry, ActionResult error, boolean healed, int displayId) {
            this.node = node;
            this.entry = entry;
            this.error = error;
            this.healed = healed;
            this.displayId = displayId;
        }
    }

    private ResolvedTarget resolveTargetOnMain(
            String path,
            String ref,
            String snapshotId,
            int displayId,
            int windowId,
            String expectedPackage,
            boolean strictGeneration,
            boolean autoHeal) throws Exception {
        String cleanRef = ref == null ? "" : ref.trim();
        String cleanPath = path == null ? "" : path.trim();
        int targetDisplay = Math.max(0, displayId);
        int targetWindow = windowId;

        if (!cleanRef.isEmpty()) {
            SnapshotRegistry.Snapshot preSnap = snapshotRegistry.getById(snapshotId);
            if (preSnap != null) {
                if (targetDisplay <= 0 && preSnap.displayId > 0) targetDisplay = preSnap.displayId;
                if (targetWindow <= 0 && preSnap.windowId > 0) targetWindow = preSnap.windowId;
            }
            ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, targetDisplay, targetWindow);
            if (pkgError != null) return new ResolvedTarget(null, null, pkgError, false, targetDisplay);

            String actualPkg = activePackageOnMain(targetDisplay, targetWindow);
            SnapshotRegistry.Resolution res = snapshotRegistry.resolve(
                snapshotId, cleanRef, expectedPackage, actualPkg, eventBus.getGeneration(), strictGeneration
            );
            if (!res.ok) {
                JSONObject data = new JSONObject();
                data.put("actualPackage", res.actualPackage);
                if (!res.expectedPackage.isEmpty()) data.put("expectedPackage", res.expectedPackage);
                if (snapshotId != null && !snapshotId.isEmpty()) data.put("snapshotId", snapshotId);
                data.put("ref", cleanRef);
                return new ResolvedTarget(null, null, ActionResult.fail(res.reason, res.message, data), false, targetDisplay);
            }
            int nodeWinId = res.entry.windowId > 0 ? res.entry.windowId : targetWindow;
            AccessibilityNodeInfo node = nodeAtPathOnTarget(res.entry.path, targetDisplay, nodeWinId);
            boolean match = false;
            if (node != null) {
                boolean isPassword = node.isPassword();
                match = SnapshotRegistry.matchesFingerprint(
                    res.entry,
                    simpleClassName(node.getClassName()),
                    safe(node.getViewIdResourceName()),
                    isPassword ? "[redacted]" : safe(node.getText()),
                    isPassword ? "" : safe(node.getContentDescription())
                );
            }
            if (node != null && match) {
                return new ResolvedTarget(node, res.entry, null, false, targetDisplay);
            }
            if (node != null) node.recycle();

            if (autoHeal && CompanionFeatureFlags.shared().isEnabled(CompanionFeatureFlags.FLAG_SELF_HEALING_RESOLVER)) {
                AccessibilityNodeInfo root = resolveRootForTarget(targetDisplay, nodeWinId);
                if (root != null) {
                    try {
                        List<AccessibilityNodeInfo> candidates = new ArrayList<>();
                        findStrongAutoHealMatches(root, res.entry, 0, candidates);
                        if (candidates.size() == 1) {
                            return new ResolvedTarget(candidates.get(0), res.entry, null, true, targetDisplay);
                        }
                        for (AccessibilityNodeInfo c : candidates) c.recycle();
                    } finally {
                        root.recycle();
                    }
                }
            }

            JSONObject data = new JSONObject()
                .put("snapshotId", res.snapshot.snapshotId)
                .put("ref", cleanRef)
                .put("path", res.entry.path)
                .put("actualPackage", actualPkg);
            String reason = node == null ? "stale_snapshot" : "node_drifted";
            String msg = node == null
                ? "Node at path " + res.entry.path + " no longer exists"
                : "Live node at " + res.entry.path + " changed since snapshot " + res.snapshot.snapshotId;
            return new ResolvedTarget(null, null, ActionResult.fail(reason, msg, data), false, targetDisplay);
        }

        ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, targetDisplay, targetWindow);
        if (pkgError != null) return new ResolvedTarget(null, null, pkgError, false, targetDisplay);

        if (cleanPath.isEmpty()) {
            return new ResolvedTarget(null, null, ActionResult.fail("missing_target", "Either 'path' or 'ref' is required"), false, targetDisplay);
        }
        AccessibilityNodeInfo node = nodeAtPathOnTarget(cleanPath, targetDisplay, targetWindow);
        if (node == null) {
            return new ResolvedTarget(null, null, ActionResult.fail("not_found", "Node not found at path: " + cleanPath), false, targetDisplay);
        }
        return new ResolvedTarget(node, null, null, false, targetDisplay);
    }

    private void findStrongAutoHealMatches(
            AccessibilityNodeInfo node,
            SnapshotRegistry.NodeEntry expected,
            int depth,
            List<AccessibilityNodeInfo> out) {
        if (node == null || depth > MAX_COMPACT_DEPTH || out.size() > 2) return;
        boolean isPwd = node.isPassword();
        if (!isPwd && SnapshotRegistry.isStrongAutoHealMatch(
                expected,
                simpleClassName(node.getClassName()),
                safe(node.getViewIdResourceName()),
                safe(node.getText()),
                safe(node.getContentDescription()),
                safe(node.getHintText()),
                node.isEditable())) {
            out.add(AccessibilityNodeInfo.obtain(node));
            if (out.size() > 1) return;
        }
        for (int i = 0; i < node.getChildCount() && out.size() <= 1; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            findStrongAutoHealMatches(child, expected, depth + 1, out);
            child.recycle();
        }
    }

    ActionResult clickTarget(
            String path, String ref, String snapshotId, int displayId, int windowId,
            String expectedPackage, boolean strictGeneration, boolean autoHeal) throws Exception {
        return onMain(() -> {
            ResolvedTarget target = resolveTargetOnMain(path, ref, snapshotId, displayId, windowId, expectedPackage, strictGeneration, autoHeal);
            if (target.error != null) return target.error;
            try {
                boolean ok = clickNodeOrAncestor(target.node);
                JSONObject meta = new JSONObject().put("displayId", target.displayId);
                if (target.healed) meta.put("healed", true);
                return ok ? ActionResult.success(meta) : ActionResult.fail("action_failed", "Click action returned false");
            } finally {
                target.node.recycle();
            }
        });
    }

    ActionResult clickTarget(String path, String ref, String snapshotId, String expectedPackage, boolean strictGeneration) throws Exception {
        return clickTarget(path, ref, snapshotId, 0, -1, expectedPackage, strictGeneration, false);
    }

    private boolean clickNodeOrAncestor(AccessibilityNodeInfo node) {
        AccessibilityNodeInfo current = node;
        boolean result = false;
        int depth = 0;
        while (current != null && depth < 6) {
            if (current.isEnabled() && current.isClickable()) {
                result = current.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                break;
            }
            AccessibilityNodeInfo parent = current.getParent();
            if (current != node) current.recycle();
            current = parent;
            depth++;
        }
        if (current != null && current != node) current.recycle();
        if (!result && node.isEnabled()) {
            result = node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        return result;
    }

    private boolean longClickNodeOrAncestor(AccessibilityNodeInfo node) {
        AccessibilityNodeInfo current = node;
        boolean result = false;
        int depth = 0;
        while (current != null && depth < 6) {
            if (current.isEnabled() && current.isLongClickable()) {
                result = current.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK);
                break;
            }
            AccessibilityNodeInfo parent = current.getParent();
            if (current != node) current.recycle();
            current = parent;
            depth++;
        }
        if (current != null && current != node) current.recycle();
        if (!result && node.isEnabled()) {
            result = node.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK);
        }
        return result;
    }

    /**
     * Unified native AccessibilityNodeInfo action runner (show_on_screen, scroll_to_position,
     * set_progress, expand, collapse, dismiss, page_up/down/left/right, select, clear_selection,
     * set_selection, copy, cut, custom_action, etc.).
     */
    ActionResult performNodeAction(
            String actionName,
            String path,
            String ref,
            String snapshotId,
            int displayId,
            int windowId,
            String expectedPackage,
            boolean strictGeneration,
            boolean autoHeal,
            JSONObject actionArgs) throws Exception {
        if (actionName == null || actionName.trim().isEmpty()) {
            return ActionResult.fail("missing_action", "node_action requires 'node_action' or 'action_name'");
        }
        final String cleanAction = actionName.trim().toLowerCase(Locale.ROOT);
        return onMain(() -> {
            ResolvedTarget resolved = resolveTargetOnMain(path, ref, snapshotId, displayId, windowId, expectedPackage, strictGeneration, autoHeal);
            if (resolved.error != null) return resolved.error;
            AccessibilityNodeInfo node = resolved.node;
            try {
                if (node.isPassword() && ("copy".equals(cleanAction) || "cut".equals(cleanAction) || "set_text".equals(cleanAction) || "paste".equals(cleanAction))) {
                    return ActionResult.fail("password_blocked", "Refusing sensitive action on password field");
                }
                if ("custom_action".equals(cleanAction)) {
                    int customId = actionArgs == null ? -1 : actionArgs.optInt("action_id", -1);
                    String customLabel = actionArgs == null ? "" : actionArgs.optString("label", "").trim().toLowerCase(Locale.ROOT);
                    List<AccessibilityNodeInfo.AccessibilityAction> list = node.getActionList();
                    if (list != null) {
                        for (AccessibilityNodeInfo.AccessibilityAction a : list) {
                            if (a == null) continue;
                            boolean idMatch = customId > 0 && a.getId() == customId;
                            boolean labelMatch = !customLabel.isEmpty() && safe(a.getLabel()).toLowerCase(Locale.ROOT).contains(customLabel);
                            if (idMatch || labelMatch) {
                                boolean ok = node.performAction(a.getId());
                                JSONObject meta = new JSONObject()
                                    .put("actionId", a.getId())
                                    .put("label", safe(a.getLabel()))
                                    .put("healed", resolved.healed);
                                return ok ? ActionResult.success(meta)
                                    : ActionResult.fail("action_failed", "Custom action returned false", meta);
                            }
                        }
                    }
                    return ActionResult.fail("custom_action_not_found", "Matching custom accessibility action not found on node");
                }

                int actionId = AccessibilityNodeInspector.resolveActionId(cleanAction);
                if (actionId <= 0) {
                    return ActionResult.fail("unsupported_action", "Unsupported node_action: " + cleanAction);
                }

                Bundle bundle = null;
                if ("scroll_to_position".equals(cleanAction) && actionArgs != null) {
                    bundle = new Bundle();
                    if (actionArgs.has("row")) bundle.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_ROW_INT, actionArgs.optInt("row", 0));
                    if (actionArgs.has("column")) bundle.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_COLUMN_INT, actionArgs.optInt("column", 0));
                } else if ("set_progress".equals(cleanAction) && actionArgs != null) {
                    bundle = new Bundle();
                    bundle.putFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, (float) actionArgs.optDouble("value", 0.0));
                } else if ("set_selection".equals(cleanAction) && actionArgs != null) {
                    bundle = new Bundle();
                    bundle.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, actionArgs.optInt("start", 0));
                    bundle.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, actionArgs.optInt("end", 0));
                } else if ("set_text".equals(cleanAction) && actionArgs != null) {
                    bundle = new Bundle();
                    bundle.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, actionArgs.optString("text", ""));
                }

                boolean ok = bundle == null ? node.performAction(actionId) : node.performAction(actionId, bundle);
                JSONObject meta = new JSONObject()
                    .put("nodeAction", cleanAction)
                    .put("displayId", resolved.displayId);
                if (resolved.healed) meta.put("healed", true);
                return ok ? ActionResult.success(meta)
                    : ActionResult.fail("action_failed", "Accessibility action '" + cleanAction + "' returned false", meta);
            } finally {
                node.recycle();
            }
        });
    }

    ActionResult setTextTarget(
            String path, String ref, String snapshotId, String text, int displayId, int windowId,
            String expectedPackage, boolean strictGeneration, boolean autoHeal) throws Exception {
        return onMain(() -> {
            ResolvedTarget resolved = resolveTargetOnMain(path, ref, snapshotId, displayId, windowId, expectedPackage, strictGeneration, autoHeal);
            if (resolved.error != null) return resolved.error;
            AccessibilityNodeInfo node = resolved.node;
            AccessibilityNodeInfo target = node;
            try {
                if (!target.isEditable()) {
                    AccessibilityNodeInfo nested = findFirstEditableDescendant(target, 0);
                    if (nested != null) target = nested;
                }
                if (target.isPassword()) {
                    return ActionResult.fail("password_blocked", "Refusing to inject text into password field");
                }
                if (!target.isEnabled()) {
                    return ActionResult.fail("node_disabled", "Target editable node is disabled");
                }
                Bundle args = new Bundle();
                args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text == null ? "" : text);
                boolean ok = target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                if (!ok) {
                    target.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                    ok = target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                }
                JSONObject meta = new JSONObject().put("displayId", resolved.displayId);
                if (resolved.healed) meta.put("healed", true);
                return ok ? ActionResult.success(meta) : ActionResult.fail("action_failed", "ACTION_SET_TEXT returned false");
            } finally {
                if (target != node && target != null) target.recycle();
                node.recycle();
            }
        });
    }

    ActionResult setTextTarget(String path, String ref, String snapshotId, String text, String expectedPackage, boolean strictGeneration) throws Exception {
        return setTextTarget(path, ref, snapshotId, text, 0, -1, expectedPackage, strictGeneration, false);
    }

    ActionResult imeAction(
            String path, String ref, String snapshotId, int displayId, int windowId,
            String expectedPackage, boolean strictGeneration, boolean autoHeal) throws Exception {
        if (Build.VERSION.SDK_INT < 30) {
            return ActionResult.fail("unsupported_api", "ACTION_IME_ENTER requires Android 11 (API 30+)");
        }
        return onMain(() -> {
            ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, displayId, windowId);
            if (pkgError != null) return pkgError;

            AccessibilityNodeInfo target = null;
            boolean hasExplicitTarget = (path != null && !path.trim().isEmpty()) || (ref != null && !ref.trim().isEmpty());
            if (hasExplicitTarget) {
                ResolvedTarget resolved = resolveTargetOnMain(path, ref, snapshotId, displayId, windowId, expectedPackage, strictGeneration, autoHeal);
                if (resolved.error != null) return resolved.error;
                target = resolved.node;
            } else {
                AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
                if (root == null) return ActionResult.fail("no_active_window", "No active accessibility window");
                try {
                    target = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
                } finally {
                    root.recycle();
                }
            }
            if (target == null) {
                return ActionResult.fail("not_found", "No focused or targeted input node for ime_action");
            }
            try {
                if (!target.isEnabled()) return ActionResult.fail("node_disabled", "Target node is disabled");
                boolean ok = target.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId());
                if (!ok) {
                    target.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                    ok = target.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId());
                }
                return ok ? ActionResult.success() : ActionResult.fail("action_failed", "ACTION_IME_ENTER returned false");
            } finally {
                target.recycle();
            }
        });
    }

    /**
     * SoftKeyboardController management: pulse_hide hides the IME cleanly and restores SHOW_MODE_AUTO
     * after 250ms so the user's keyboard is never left stuck hidden.
     */
    ActionResult keyboardControl(String mode) throws Exception {
        final String m = mode == null ? "pulse_hide" : mode.trim().toLowerCase(Locale.ROOT);
        return onMain(() -> {
            SoftKeyboardController ctrl = getSoftKeyboardController();
            if ("status".equals(m)) {
                int current = ctrl.getShowMode();
                return ActionResult.success(new JSONObject().put("showMode", current));
            }
            if ("auto".equals(m)) {
                boolean ok = ctrl.setShowMode(SHOW_MODE_AUTO);
                keyboardModeModified = false;
                return ok ? ActionResult.success(new JSONObject().put("mode", "auto"))
                    : ActionResult.fail("action_failed", "Could not restore SHOW_MODE_AUTO");
            }
            if ("hidden".equals(m)) {
                boolean ok = ctrl.setShowMode(SHOW_MODE_HIDDEN);
                if (ok) keyboardModeModified = true;
                return ok ? ActionResult.success(new JSONObject().put("mode", "hidden"))
                    : ActionResult.fail("action_failed", "Could not set SHOW_MODE_HIDDEN");
            }
            // Default: safe pulse_hide (hides soft keyboard and immediately schedules SHOW_MODE_AUTO restore)
            boolean ok = ctrl.setShowMode(SHOW_MODE_HIDDEN);
            if (ok) {
                keyboardModeModified = true;
                mainHandler.postDelayed(() -> {
                    try {
                        getSoftKeyboardController().setShowMode(SHOW_MODE_AUTO);
                        keyboardModeModified = false;
                    } catch (Exception ignored) {}
                }, 260L);
                return ActionResult.success(new JSONObject().put("mode", "pulse_hide"));
            }
            return ActionResult.fail("action_failed", "SoftKeyboardController.setShowMode returned false");
        });
    }

    ActionResult longPress(
            String path, String ref, String snapshotId, Double x, Double y,
            long durationMs, int displayId, int windowId, String expectedPackage,
            boolean strictGeneration, boolean autoHeal) throws Exception {
        long clampedDuration = Math.max(400L, Math.min(3000L, durationMs));
        int targetDisplay = Math.max(0, displayId);
        if (x != null && y != null) {
            ActionResult pkgError = checkPackageGuard(expectedPackage, targetDisplay, windowId);
            if (pkgError != null) return pkgError;
            boolean ok = dispatchGestureBlocking(x.floatValue(), y.floatValue(), x.floatValue(), y.floatValue(), clampedDuration, targetDisplay);
            return ok ? ActionResult.success(new JSONObject().put("displayId", targetDisplay))
                : ActionResult.fail("gesture_failed", "long_press gesture failed");
        }

        float[] fallbackCenter = new float[2];
        boolean[] hasFallback = new boolean[1];
        int[] resolvedDisplay = new int[]{targetDisplay};
        ActionResult nodeRes = onMain(() -> {
            ResolvedTarget resolved = resolveTargetOnMain(path, ref, snapshotId, targetDisplay, windowId, expectedPackage, strictGeneration, autoHeal);
            if (resolved.error != null) return resolved.error;
            resolvedDisplay[0] = resolved.displayId;
            try {
                if (longClickNodeOrAncestor(resolved.node)) {
                    return ActionResult.success(new JSONObject().put("mode", "a11y_long_click").put("displayId", resolved.displayId));
                }
                Rect bounds = new Rect();
                resolved.node.getBoundsInScreen(bounds);
                if (bounds.width() > 0 && bounds.height() > 0) {
                    fallbackCenter[0] = bounds.exactCenterX();
                    fallbackCenter[1] = bounds.exactCenterY();
                    hasFallback[0] = true;
                }
                return null;
            } finally {
                resolved.node.recycle();
            }
        });
        if (nodeRes != null) return nodeRes;
        if (!hasFallback[0]) {
            return ActionResult.fail("action_failed", "Target node does not support long_click and has empty bounds");
        }
        boolean ok = dispatchGestureBlocking(fallbackCenter[0], fallbackCenter[1], fallbackCenter[0], fallbackCenter[1], clampedDuration, resolvedDisplay[0]);
        return ok
            ? ActionResult.success(new JSONObject().put("mode", "gesture_hold").put("x", fallbackCenter[0]).put("y", fallbackCenter[1]).put("displayId", resolvedDisplay[0]))
            : ActionResult.fail("gesture_failed", "long_press gesture fallback failed");
    }

    ActionResult doubleTap(
            String path, String ref, String snapshotId, Double x, Double y,
            long intervalMs, int displayId, int windowId, String expectedPackage,
            boolean strictGeneration, boolean autoHeal) throws Exception {
        long gapMs = Math.max(40L, Math.min(250L, intervalMs));
        final int initialDisplay = Math.max(0, displayId);
        int targetDisplay = initialDisplay;
        float tx;
        float ty;
        if (x != null && y != null) {
            ActionResult pkgError = checkPackageGuard(expectedPackage, initialDisplay, windowId);
            if (pkgError != null) return pkgError;
            tx = x.floatValue();
            ty = y.floatValue();
        } else {
            float[] center = new float[2];
            int[] resolvedDisplay = new int[]{initialDisplay};
            ActionResult resolveErr = onMain(() -> {
                ResolvedTarget resolved = resolveTargetOnMain(path, ref, snapshotId, initialDisplay, windowId, expectedPackage, strictGeneration, autoHeal);
                if (resolved.error != null) return resolved.error;
                resolvedDisplay[0] = resolved.displayId;
                try {
                    Rect bounds = new Rect();
                    resolved.node.getBoundsInScreen(bounds);
                    if (bounds.width() <= 0 || bounds.height() <= 0) {
                        return ActionResult.fail("empty_bounds", "Target node has empty screen bounds");
                    }
                    center[0] = bounds.exactCenterX();
                    center[1] = bounds.exactCenterY();
                    return null;
                } finally {
                    resolved.node.recycle();
                }
            });
            if (resolveErr != null) return resolveErr;
            tx = center[0];
            ty = center[1];
            targetDisplay = resolvedDisplay[0];
        }

        boolean ok = dispatchDoubleTapBlocking(tx, ty, gapMs, targetDisplay);
        return ok
            ? ActionResult.success(new JSONObject().put("x", tx).put("y", ty).put("displayId", targetDisplay))
            : ActionResult.fail("gesture_failed", "double_tap gesture failed");
    }

    ActionResult drag(
            float x1, float y1, float x2, float y2,
            long holdMs, long moveMs, int displayId, String expectedPackage) throws Exception {
        int targetDisplay = Math.max(0, displayId);
        ActionResult pkgError = checkPackageGuard(expectedPackage, targetDisplay, -1);
        if (pkgError != null) return pkgError;
        long clampedHold = Math.max(0L, Math.min(2000L, holdMs));
        long clampedMove = Math.max(80L, Math.min(4000L, moveMs));

        GestureDescription.Builder builder = new GestureDescription.Builder();
        applyGestureDisplayId(builder, targetDisplay);
        if (clampedHold > 0L && Build.VERSION.SDK_INT >= 26) {
            Path holdPath = new Path();
            holdPath.moveTo(x1, y1);
            GestureDescription.StrokeDescription holdStroke =
                new GestureDescription.StrokeDescription(holdPath, 0L, clampedHold, true);
            Path movePath = new Path();
            movePath.moveTo(x1, y1);
            movePath.lineTo(x2, y2);
            GestureDescription.StrokeDescription moveStroke = holdStroke.continueStroke(movePath, 0L, clampedMove, false);
            builder.addStroke(holdStroke);
            builder.addStroke(moveStroke);
        } else {
            Path p = new Path();
            p.moveTo(x1, y1);
            p.lineTo(x2, y2);
            builder.addStroke(new GestureDescription.StrokeDescription(p, 0L, clampedMove));
        }
        boolean ok = runGesture(builder.build(), clampedHold + clampedMove + 2500L);
        return ok ? ActionResult.success(new JSONObject().put("displayId", targetDisplay))
            : ActionResult.fail("gesture_failed", "drag gesture failed");
    }

    ActionResult pinch(
            float cx, float cy, float startRadius, float endRadius,
            long durationMs, int displayId, String expectedPackage) throws Exception {
        int targetDisplay = Math.max(0, displayId);
        ActionResult pkgError = checkPackageGuard(expectedPackage, targetDisplay, -1);
        if (pkgError != null) return pkgError;
        float r1 = Math.max(20f, Math.min(800f, startRadius));
        float r2 = Math.max(20f, Math.min(800f, endRadius));
        long dur = Math.max(120L, Math.min(3000L, durationMs));

        Path f1 = new Path();
        f1.moveTo(cx - r1, cy);
        f1.lineTo(cx - r2, cy);
        Path f2 = new Path();
        f2.moveTo(cx + r1, cy);
        f2.lineTo(cx + r2, cy);

        GestureDescription.Builder builder = new GestureDescription.Builder();
        applyGestureDisplayId(builder, targetDisplay);
        builder.addStroke(new GestureDescription.StrokeDescription(f1, 0L, dur));
        builder.addStroke(new GestureDescription.StrokeDescription(f2, 0L, dur));
        boolean ok = runGesture(builder.build(), dur + 2500L);
        return ok ? ActionResult.success(new JSONObject().put("displayId", targetDisplay).put("startRadius", r1).put("endRadius", r2))
            : ActionResult.fail("gesture_failed", "pinch gesture failed");
    }

    private AccessibilityNodeInfo findFirstEditableDescendant(AccessibilityNodeInfo node, int depth) {
        if (node == null || depth > 3) return null;
        if (node.isEditable()) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            AccessibilityNodeInfo found = findFirstEditableDescendant(child, depth + 1);
            if (found != null) {
                if (found != child) child.recycle();
                return found;
            }
            child.recycle();
        }
        return null;
    }

    ActionResult clickAnyText(
            List<String> queries, String viewId, long timeoutMs,
            int displayId, int windowId, String expectedPackage) throws Exception {
        long clampedTimeout = Math.max(0L, Math.min(15_000L, timeoutMs));
        long deadline = SystemClock.uptimeMillis() + clampedTimeout;
        List<String> needles = new ArrayList<>();
        if (queries != null) {
            for (String q : queries) {
                if (q != null && !q.trim().isEmpty()) needles.add(q.trim().toLowerCase(Locale.ROOT));
            }
        }
        final String vid = viewId == null ? "" : viewId.trim();
        if (needles.isEmpty() && vid.isEmpty()) {
            return ActionResult.fail("missing_query", "click_text requires 'text', 'texts', or 'view_id'");
        }
        while (true) {
            long genBefore = eventBus.getGeneration();
            ActionResult attempt = onMain(() -> {
                ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, displayId, windowId);
                if (pkgError != null) return pkgError;

                AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
                if (root == null) return null;
                try {
                    if (!vid.isEmpty()) {
                        List<AccessibilityNodeInfo> byId = root.findAccessibilityNodeInfosByViewId(vid);
                        if (byId != null) {
                            for (AccessibilityNodeInfo candidate : byId) {
                                boolean ok = clickNodeOrAncestor(candidate);
                                candidate.recycle();
                                if (ok) return ActionResult.success(new JSONObject().put("matchedBy", "view_id").put("viewId", vid));
                            }
                        }
                    }
                    for (String needle : needles) {
                        AccessibilityNodeInfo match = findFirstMatchingNode(root, needle, 0);
                        if (match != null) {
                            boolean ok = clickNodeOrAncestor(match);
                            if (match != root) match.recycle();
                            if (ok) return ActionResult.success(new JSONObject().put("matchedBy", "text").put("matchedText", needle));
                        }
                    }
                    return null;
                } finally {
                    root.recycle();
                }
            });
            if (attempt != null) return attempt;
            long remaining = deadline - SystemClock.uptimeMillis();
            if (remaining <= 0L) {
                return ActionResult.fail("timeout", "Element not found within timeout: " + (needles.isEmpty() ? vid : needles.toString()));
            }
            eventBus.awaitUiGenerationChange(genBefore, Math.min(remaining, 350L));
        }
    }

    ActionResult clickText(String query, String viewId, long timeoutMs, int displayId, int windowId, String expectedPackage) throws Exception {
        List<String> list = (query == null || query.trim().isEmpty()) ? Collections.emptyList() : Collections.singletonList(query);
        return clickAnyText(list, viewId, timeoutMs, displayId, windowId, expectedPackage);
    }

    ActionResult clickText(String query, String viewId, long timeoutMs, String expectedPackage) throws Exception {
        return clickText(query, viewId, timeoutMs, 0, -1, expectedPackage);
    }

    ActionResult assertText(
            String query, String viewId, String expectedPackage,
            int displayId, int windowId, boolean shouldExist) throws Exception {
        String needle = query == null ? "" : query.toLowerCase(Locale.ROOT).trim();
        String vid = viewId == null ? "" : viewId.trim();
        if (needle.isEmpty() && vid.isEmpty()) {
            return ActionResult.fail("missing_query", "assert_text requires 'text' or 'view_id'");
        }
        return onMain(() -> {
            ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, displayId, windowId);
            if (pkgError != null) return pkgError;
            AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
            if (root == null) return ActionResult.fail("no_active_window", "No active accessibility window");
            try {
                JSONObject matched = findMatchingNodeSummary(root, needle, vid);
                boolean found = matched != null;
                JSONObject data = new JSONObject().put("found", found).put("expected", shouldExist);
                if (matched != null) data.put("element", matched);
                return (found == shouldExist)
                    ? ActionResult.success(data)
                    : ActionResult.fail("assertion_failed", "Expected found=" + shouldExist + " but got " + found, data);
            } finally {
                root.recycle();
            }
        });
    }

    ActionResult waitForText(String query, String viewId, String expectedPackage, int displayId, int windowId, long timeoutMs) throws Exception {
        long start = SystemClock.uptimeMillis();
        long clampedTimeout = Math.max(0L, Math.min(20_000L, timeoutMs));
        long deadline = start + clampedTimeout;
        String needle = query == null ? "" : query.toLowerCase(Locale.ROOT).trim();
        String vid = viewId == null ? "" : viewId.trim();
        if (needle.isEmpty() && vid.isEmpty()) {
            return ActionResult.fail("missing_query", "wait_for_text requires 'text' or 'view_id'");
        }

        while (true) {
            long genBefore = eventBus.getGeneration();
            ActionResult check = onMain(() -> {
                ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, displayId, windowId);
                if (pkgError != null) return pkgError;

                AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
                if (root == null) return null;
                try {
                    String pkg = safe(root.getPackageName());
                    JSONObject matched = findMatchingNodeSummary(root, needle, vid);
                    if (matched != null) {
                        JSONObject data = new JSONObject();
                        data.put("found", true);
                        data.put("package", pkg);
                        data.put("element", matched);
                        data.put("elapsedMs", SystemClock.uptimeMillis() - start);
                        return ActionResult.success(data);
                    }
                    return null;
                } finally {
                    root.recycle();
                }
            });
            if (check != null) return check;

            long remaining = deadline - SystemClock.uptimeMillis();
            if (remaining <= 0L) {
                JSONObject data = new JSONObject()
                    .put("found", false)
                    .put("elapsedMs", SystemClock.uptimeMillis() - start);
                return ActionResult.fail("timeout", "Text not found within " + clampedTimeout + "ms: " + (needle.isEmpty() ? vid : query), data);
            }
            eventBus.awaitUiGenerationChange(genBefore, Math.min(remaining, 400L));
        }
    }

    ActionResult waitGone(String query, String viewId, String expectedPackage, int displayId, int windowId, long timeoutMs) throws Exception {
        long start = SystemClock.uptimeMillis();
        long clampedTimeout = Math.max(0L, Math.min(20_000L, timeoutMs));
        long deadline = start + clampedTimeout;
        String needle = query == null ? "" : query.toLowerCase(Locale.ROOT).trim();
        String vid = viewId == null ? "" : viewId.trim();
        if (needle.isEmpty() && vid.isEmpty()) {
            return ActionResult.fail("missing_query", "wait_gone requires 'text' or 'view_id'");
        }

        while (true) {
            long genBefore = eventBus.getGeneration();
            ActionResult check = onMain(() -> {
                ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, displayId, windowId);
                if (pkgError != null) return pkgError;
                AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
                if (root == null) {
                    return ActionResult.success(new JSONObject().put("gone", true).put("elapsedMs", SystemClock.uptimeMillis() - start));
                }
                try {
                    JSONObject matched = findMatchingNodeSummary(root, needle, vid);
                    if (matched == null) {
                        return ActionResult.success(new JSONObject().put("gone", true).put("elapsedMs", SystemClock.uptimeMillis() - start));
                    }
                    return null;
                } finally {
                    root.recycle();
                }
            });
            if (check != null) return check;

            long remaining = deadline - SystemClock.uptimeMillis();
            if (remaining <= 0L) {
                return ActionResult.fail("timeout", "Target still visible after " + clampedTimeout + "ms: " + (needle.isEmpty() ? vid : query),
                    new JSONObject().put("gone", false).put("elapsedMs", SystemClock.uptimeMillis() - start));
            }
            eventBus.awaitUiGenerationChange(genBefore, Math.min(remaining, 400L));
        }
    }

    ActionResult waitIdle(long quietMs, long timeoutMs) throws Exception {
        long start = SystemClock.uptimeMillis();
        boolean settled = eventBus.awaitIdle(quietMs, timeoutMs);
        JSONObject data = new JSONObject()
            .put("settled", settled)
            .put("quietMs", quietMs)
            .put("elapsedMs", SystemClock.uptimeMillis() - start);
        return settled
            ? ActionResult.success(data)
            : ActionResult.fail("timeout", "UI did not settle within " + timeoutMs + "ms", data);
    }

    ActionResult assertPackage(String expectedPackage, int displayId, long timeoutMs) throws Exception {
        if (expectedPackage == null || expectedPackage.trim().isEmpty()) {
            return ActionResult.fail("missing_package", "assert_package requires 'package'");
        }
        String expected = expectedPackage.trim();
        long start = SystemClock.uptimeMillis();
        long clampedTimeout = Math.max(0L, Math.min(15_000L, timeoutMs));
        long deadline = start + clampedTimeout;

        while (true) {
            long seqBefore = eventBus.getLatestSeq();
            String actual = getActivePackageOnDisplay(displayId);
            if (expected.equals(actual)) {
                JSONObject data = new JSONObject()
                    .put("package", actual)
                    .put("displayId", Math.max(0, displayId))
                    .put("elapsedMs", SystemClock.uptimeMillis() - start);
                return ActionResult.success(data);
            }
            long remaining = deadline - SystemClock.uptimeMillis();
            if (remaining <= 0L) {
                JSONObject data = new JSONObject()
                    .put("expectedPackage", expected)
                    .put("actualPackage", actual)
                    .put("elapsedMs", SystemClock.uptimeMillis() - start);
                return ActionResult.fail("package_mismatch", "Expected package '" + expected + "' but found '" + actual + "'", data);
            }
            eventBus.awaitEvent(seqBefore, Collections.singleton("window_state_changed"), expected, null, Math.min(remaining, 400L));
        }
    }

    /**
     * Passive read-only human gate inspection across active native Android windows.
     * Never clicks, types, or interacts with any gate or prompt.
     */
    JSONObject checkNativeUiGate(int displayId) throws Exception {
        final int targetDisplay = Math.max(0, displayId);
        return onMain(() -> {
            List<AccessibilityWindowInfo> wins = windowsForDisplay(targetDisplay);
            StringBuilder titles = new StringBuilder();
            StringBuilder texts = new StringBuilder();
            String primaryPkg = "";
            boolean[] flags = new boolean[4]; // 0=password, 1=otp, 2=biometric, 3=permission

            for (AccessibilityWindowInfo win : wins) {
                if (win == null) continue;
                int wType = win.getType();
                if (wType == AccessibilityWindowInfo.TYPE_INPUT_METHOD) continue;
                String wt = safe(win.getTitle()).trim();
                if (!wt.isEmpty()) titles.append(wt).append('\n');

                AccessibilityNodeInfo root = win.getRoot();
                if (root == null) continue;
                try {
                    String pkg = safe(root.getPackageName());
                    if (isImePackage(pkg)) continue;
                    if (primaryPkg.isEmpty() || win.isFocused()) primaryPkg = pkg;
                    if (pkg.toLowerCase(Locale.ROOT).contains("permissioncontroller")
                            || pkg.toLowerCase(Locale.ROOT).contains("lbe.security")) {
                        flags[3] = true;
                    }
                    scanForPassiveGates(root, 0, texts, flags);
                } finally {
                    root.recycle();
                }
            }

            HumanGateDetector.NativeScreenObservation obs = new HumanGateDetector.NativeScreenObservation(
                primaryPkg, titles.toString(), texts.toString(), flags[0], flags[1], flags[2], flags[3]
            );
            HumanGateDetector.GateSignal sig = HumanGateDetector.inspectNative(obs);
            JSONObject out = new JSONObject();
            out.put("ok", true);
            out.put("displayId", targetDisplay);
            out.put("package", primaryPkg);
            out.put("detected", sig.detected);
            out.put("kind", sig.kind.name());
            out.put("matchedRule", sig.matchedRule);
            out.put("url", sig.url);
            out.put("summary", sig.summary);
            return out;
        });
    }

    private void scanForPassiveGates(AccessibilityNodeInfo node, int depth, StringBuilder texts, boolean[] flags) {
        if (node == null || depth > 28 || texts.length() > 3000) return;
        if (node.isPassword()) {
            flags[0] = true;
        } else {
            String vid = safe(node.getViewIdResourceName()).toLowerCase(Locale.ROOT);
            String txt = safe(node.getText()).trim();
            String desc = safe(node.getContentDescription()).trim();
            String hint = safe(node.getHintText()).trim();
            if (vid.contains("otp") || vid.contains("2fa") || vid.contains("pin_code")
                    || hint.toLowerCase(Locale.ROOT).contains("otp")
                    || hint.toLowerCase(Locale.ROOT).contains("código")) {
                if (node.isEditable()) flags[1] = true;
            }
            if (vid.contains("biometric") || vid.contains("fingerprint")) {
                flags[2] = true;
            }
            if (vid.contains("permission_allow") || vid.contains("permission_deny")) {
                flags[3] = true;
            }
            if (!txt.isEmpty()) texts.append(txt).append(' ');
            if (!desc.isEmpty() && !desc.equals(txt)) texts.append(desc).append(' ');
        }
        for (int i = 0; i < node.getChildCount() && texts.length() <= 3000; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            scanForPassiveGates(child, depth + 1, texts, flags);
            child.recycle();
        }
    }

    private JSONObject findMatchingNodeSummary(AccessibilityNodeInfo root, String needle, String viewId) throws Exception {
        if (viewId != null && !viewId.isEmpty()) {
            List<AccessibilityNodeInfo> byId = root.findAccessibilityNodeInfosByViewId(viewId);
            if (byId != null && !byId.isEmpty()) {
                AccessibilityNodeInfo first = byId.get(0);
                JSONObject summary = summarizeNode(first, "");
                for (AccessibilityNodeInfo item : byId) item.recycle();
                return summary;
            }
        }
        if (needle != null && !needle.isEmpty()) {
            String[] matchedPath = new String[1];
            AccessibilityNodeInfo found = findFirstMatchingNodeWithPath(root, needle, "0", 0, matchedPath);
            if (found != null) {
                JSONObject summary = summarizeNode(found, matchedPath[0]);
                if (found != root) found.recycle();
                return summary;
            }
        }
        return null;
    }

    private JSONObject summarizeNode(AccessibilityNodeInfo node, String path) throws Exception {
        JSONObject item = new JSONObject();
        boolean isPassword = node.isPassword();
        if (path != null && !path.isEmpty()) item.put("path", path);
        item.put("class", simpleClassName(node.getClassName()));
        String text = isPassword ? "[redacted]" : safe(node.getText()).trim();
        String desc = isPassword ? "" : safe(node.getContentDescription()).trim();
        String vid = safe(node.getViewIdResourceName());
        if (!text.isEmpty()) item.put("text", text);
        if (!desc.isEmpty()) item.put("description", desc);
        if (!vid.isEmpty()) item.put("viewId", vid);
        Rect b = new Rect();
        node.getBoundsInScreen(b);
        item.put("bounds", new JSONArray().put(b.left).put(b.top).put(b.right).put(b.bottom));
        return item;
    }

    private AccessibilityNodeInfo findFirstMatchingNode(AccessibilityNodeInfo node, String needle, int depth) {
        if (node == null || depth > MAX_COMPACT_DEPTH) return null;
        if (!node.isPassword()) {
            String text = safe(node.getText()).toLowerCase(Locale.ROOT);
            String desc = safe(node.getContentDescription()).toLowerCase(Locale.ROOT);
            String hint = safe(node.getHintText()).toLowerCase(Locale.ROOT);
            if (text.contains(needle) || desc.contains(needle) || hint.contains(needle)) return node;
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            AccessibilityNodeInfo found = findFirstMatchingNode(child, needle, depth + 1);
            if (found != null) {
                if (found != child) child.recycle();
                return found;
            }
            child.recycle();
        }
        return null;
    }

    private AccessibilityNodeInfo findFirstMatchingNodeWithPath(
            AccessibilityNodeInfo node, String needle, String path, int depth, String[] outPath) {
        if (node == null || depth > MAX_COMPACT_DEPTH) return null;
        if (!node.isPassword()) {
            String text = safe(node.getText()).toLowerCase(Locale.ROOT);
            String desc = safe(node.getContentDescription()).toLowerCase(Locale.ROOT);
            String hint = safe(node.getHintText()).toLowerCase(Locale.ROOT);
            if (text.contains(needle) || desc.contains(needle) || hint.contains(needle)) {
                outPath[0] = path;
                return node;
            }
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            AccessibilityNodeInfo found = findFirstMatchingNodeWithPath(child, needle, path + "." + i, depth + 1, outPath);
            if (found != null) {
                if (found != child) child.recycle();
                return found;
            }
            child.recycle();
        }
        return null;
    }

    ActionResult scroll(
            String direction, String path, String ref, String snapshotId,
            int displayId, int windowId, String expectedPackage,
            boolean strictGeneration, boolean autoHeal) throws Exception {
        String dir = direction == null ? "forward" : direction.trim().toLowerCase(Locale.ROOT);
        return onMain(() -> {
            ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, displayId, windowId);
            if (pkgError != null) return pkgError;

            AccessibilityNodeInfo target = null;
            boolean explicit = (path != null && !path.trim().isEmpty()) || (ref != null && !ref.trim().isEmpty());
            if (explicit) {
                ResolvedTarget resolved = resolveTargetOnMain(path, ref, snapshotId, displayId, windowId, expectedPackage, strictGeneration, autoHeal);
                if (resolved.error != null) return resolved.error;
                target = findScrollableSelfOrRelative(resolved.node);
                if (target != resolved.node) resolved.node.recycle();
            } else {
                AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
                if (root == null) return ActionResult.fail("no_active_window", "No active accessibility window");
                try {
                    boolean verticalOnly = "forward".equals(dir)
                        || "backward".equals(dir)
                        || "up".equals(dir)
                        || "down".equals(dir);
                    target = findBestScrollableNode(root, 0, verticalOnly);
                } finally {
                    root.recycle();
                }
            }

            if (target == null) {
                return ActionResult.fail("not_scrollable", "No scrollable container found");
            }
            try {
                boolean ok = performDirectionalScroll(target, dir);
                return ok ? ActionResult.success() : ActionResult.fail("scroll_failed", "Scroll action returned false (possibly end of list)");
            } finally {
                target.recycle();
            }
        });
    }

    private boolean performDirectionalScroll(AccessibilityNodeInfo scrollable, String dir) {
        boolean isVertical = "forward".equals(dir) || "down".equals(dir)
            || "backward".equals(dir) || "up".equals(dir);
        boolean horizontalContainer = ElementSelectorResolver.isHorizontalScrollContainer(
            safe(scrollable.getClassName()), safe(scrollable.getViewIdResourceName())
        );
        int primaryAction;
        int fallbackAction;
        switch (dir) {
            case "backward":
            case "up":
                primaryAction = AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_UP.getId();
                fallbackAction = AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD;
                break;
            case "left":
                primaryAction = AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_LEFT.getId();
                fallbackAction = AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD;
                break;
            case "right":
                primaryAction = AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_RIGHT.getId();
                fallbackAction = AccessibilityNodeInfo.ACTION_SCROLL_FORWARD;
                break;
            case "down":
            case "forward":
            default:
                primaryAction = AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_DOWN.getId();
                fallbackAction = AccessibilityNodeInfo.ACTION_SCROLL_FORWARD;
                break;
        }
        if (scrollable.performAction(primaryAction)) return true;
        if (isVertical && (horizontalContainer || !isVerticalScrollableCandidate(scrollable))) return false;
        return scrollable.performAction(fallbackAction);
    }

    private AccessibilityNodeInfo findScrollableSelfOrRelative(AccessibilityNodeInfo node) {
        if (node == null) return null;
        if (node.isScrollable()) return node;
        AccessibilityNodeInfo desc = findBestScrollableNode(node, 0, false);
        if (desc != null) return desc;
        AccessibilityNodeInfo current = node.getParent();
        int depth = 0;
        while (current != null && depth < 6) {
            if (current.isScrollable()) return current;
            AccessibilityNodeInfo parent = current.getParent();
            current.recycle();
            current = parent;
            depth++;
        }
        if (current != null) current.recycle();
        return null;
    }

    private AccessibilityNodeInfo findBestScrollableNode(AccessibilityNodeInfo root, int depth) {
        return findBestScrollableNode(root, depth, false);
    }

    private AccessibilityNodeInfo findBestScrollableNode(
            AccessibilityNodeInfo root,
            int depth,
            boolean verticalOnly) {
        AccessibilityNodeInfo[] best = new AccessibilityNodeInfo[1];
        long[] bestArea = new long[]{-1L};
        scanBestScrollable(root, depth, verticalOnly, best, bestArea);
        return best[0];
    }

    private void scanBestScrollable(
            AccessibilityNodeInfo node,
            int depth,
            boolean verticalOnly,
            AccessibilityNodeInfo[] best,
            long[] bestArea) {
        if (node == null || depth > MAX_TREE_DEPTH) return;
        if (node.isScrollable() && (!verticalOnly || isVerticalScrollableCandidate(node))) {
            Rect r = new Rect();
            node.getBoundsInScreen(r);
            long area = (long) Math.max(0, r.width()) * (long) Math.max(0, r.height());
            if (area > bestArea[0]) {
                if (best[0] != null) best[0].recycle();
                best[0] = AccessibilityNodeInfo.obtain(node);
                bestArea[0] = area;
            }
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            scanBestScrollable(child, depth + 1, verticalOnly, best, bestArea);
            child.recycle();
        }
    }

    private boolean isVerticalScrollableCandidate(AccessibilityNodeInfo node) {
        if (node == null || !node.isScrollable()) return false;
        Rect r = new Rect();
        node.getBoundsInScreen(r);
        boolean hasVert = false;
        boolean hasHoriz = false;
        List<AccessibilityNodeInfo.AccessibilityAction> actions = node.getActionList();
        if (actions != null) {
            for (AccessibilityNodeInfo.AccessibilityAction act : actions) {
                int id = act.getId();
                if (id == AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_DOWN.getId()
                        || id == AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_UP.getId()) {
                    hasVert = true;
                } else if (id == AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_LEFT.getId()
                        || id == AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_RIGHT.getId()) {
                    hasHoriz = true;
                }
            }
        }
        return ElementSelectorResolver.isVerticalScrollableNode(
            safe(node.getClassName()),
            safe(node.getViewIdResourceName()),
            node.isScrollable(),
            node.isVisibleToUser(),
            r.left,
            r.top,
            r.right,
            r.bottom,
            hasVert,
            hasHoriz
        );
    }

    private AccessibilityNodeInfo findFirstNodeByViewId(AccessibilityNodeInfo node, String viewId, int depth) {
        if (node == null || depth > MAX_TREE_DEPTH) return null;
        if (viewId.equals(safe(node.getViewIdResourceName())) && node.isVisibleToUser()) {
            return AccessibilityNodeInfo.obtain(node);
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            AccessibilityNodeInfo found = findFirstNodeByViewId(child, viewId, depth + 1);
            child.recycle();
            if (found != null) return found;
        }
        return null;
    }

    private AccessibilityNodeInfo findVerticalScrollableAncestorOfViewId(
            AccessibilityNodeInfo root,
            String viewId,
            int depth) {
        if (root == null || viewId == null || viewId.isEmpty()) return null;
        AccessibilityNodeInfo match = findFirstNodeByViewId(root, viewId, depth);
        if (match == null) return null;
        if (isVerticalScrollableCandidate(match)) {
            return match;
        }
        AccessibilityNodeInfo current = match.getParent();
        match.recycle();
        int hops = 0;
        while (current != null && hops < 10) {
            if (isVerticalScrollableCandidate(current)) {
                return current;
            }
            AccessibilityNodeInfo parent = current.getParent();
            current.recycle();
            current = parent;
            hops++;
        }
        if (current != null) current.recycle();
        return null;
    }

    ActionResult scrollUntil(
            String query, String viewId, String containerPath, String containerRef, String snapshotId,
            String direction, int maxScrolls, long delayMs, boolean clickMatch,
            int displayId, int windowId, String expectedPackage) throws Exception {
        long start = SystemClock.uptimeMillis();
        String needle = query == null ? "" : query.toLowerCase(Locale.ROOT).trim();
        String vid = viewId == null ? "" : viewId.trim();
        if (needle.isEmpty() && vid.isEmpty()) {
            return ActionResult.fail("missing_query", "scroll_until requires 'text' or 'view_id'");
        }
        int limit = Math.max(1, Math.min(25, maxScrolls));
        long waitAfterScroll = Math.max(50L, Math.min(2000L, delayMs));
        String dir = direction == null ? "forward" : direction.trim().toLowerCase(Locale.ROOT);
        int targetDisplay = Math.max(0, displayId);

        int scrollsPerformed = 0;
        for (int step = 0; step <= limit; step++) {
            ActionResult check = onMain(() -> {
                ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, targetDisplay, windowId);
                if (pkgError != null) return pkgError;
                AccessibilityNodeInfo root = resolveRootForTarget(targetDisplay, windowId);
                if (root == null) return ActionResult.fail("no_active_window", "No active accessibility window");
                try {
                    JSONObject matched = null;
                    boolean clicked = false;
                    if (!vid.isEmpty()) {
                        List<AccessibilityNodeInfo> byId = root.findAccessibilityNodeInfosByViewId(vid);
                        if (byId != null && !byId.isEmpty()) {
                            AccessibilityNodeInfo first = byId.get(0);
                            matched = summarizeNode(first, "");
                            if (clickMatch) clicked = clickNodeOrAncestor(first);
                            for (AccessibilityNodeInfo item : byId) item.recycle();
                        }
                    }
                    if (matched == null && !needle.isEmpty()) {
                        String[] matchedPath = new String[1];
                        AccessibilityNodeInfo found = findFirstMatchingNodeWithPath(root, needle, "0", 0, matchedPath);
                        if (found != null) {
                            matched = summarizeNode(found, matchedPath[0]);
                            if (clickMatch) clicked = clickNodeOrAncestor(found);
                            if (found != root) found.recycle();
                        }
                    }
                    if (matched != null) {
                        JSONObject data = new JSONObject();
                        data.put("found", true);
                        data.put("clicked", clicked);
                        data.put("element", matched);
                        return ActionResult.success(data);
                    }
                    return null;
                } finally {
                    root.recycle();
                }
            });

            if (check != null) {
                if (check.ok && check.data != null) {
                    check.data.put("scrollsPerformed", scrollsPerformed);
                    check.data.put("elapsedMs", SystemClock.uptimeMillis() - start);
                }
                return check;
            }

            if (step == limit) break;

            long genBefore = eventBus.getGeneration();
            ActionResult scrollRes = scroll(dir, containerPath, containerRef, snapshotId, targetDisplay, windowId, expectedPackage, false, true);
            if (!scrollRes.ok) {
                if ("package_mismatch".equals(scrollRes.reason)) return scrollRes;
                android.util.DisplayMetrics dm = getResources().getDisplayMetrics();
                int w = dm.widthPixels;
                int h = dm.heightPixels;
                boolean swiped;
                if ("backward".equals(dir) || "up".equals(dir)) {
                    swiped = dispatchGestureBlocking(w * 0.5f, h * 0.30f, w * 0.5f, h * 0.72f, 300L, targetDisplay);
                } else if ("left".equals(dir)) {
                    swiped = dispatchGestureBlocking(w * 0.20f, h * 0.5f, w * 0.80f, h * 0.5f, 280L, targetDisplay);
                } else if ("right".equals(dir)) {
                    swiped = dispatchGestureBlocking(w * 0.80f, h * 0.5f, w * 0.20f, h * 0.5f, 280L, targetDisplay);
                } else {
                    swiped = dispatchGestureBlocking(w * 0.5f, h * 0.72f, w * 0.5f, h * 0.28f, 300L, targetDisplay);
                }
                if (!swiped) break;
            }
            scrollsPerformed++;
            eventBus.awaitUiGenerationChange(genBefore, waitAfterScroll);
            Thread.sleep(Math.min(60L, waitAfterScroll));
        }

        JSONObject data = new JSONObject()
            .put("found", false)
            .put("scrollsPerformed", scrollsPerformed)
            .put("elapsedMs", SystemClock.uptimeMillis() - start);
        return ActionResult.fail("not_found", "Target not found after " + scrollsPerformed + " scrolls: " + (needle.isEmpty() ? vid : query), data);
    }

    String getClipboard() throws Exception {
        return onMain(() -> {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm == null || !cm.hasPrimaryClip()) return "";
            android.content.ClipData clip = cm.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(this);
            return text == null ? "" : text.toString();
        });
    }

    boolean setClipboard(String text) throws Exception {
        return onMain(() -> {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm == null) return false;
            cm.setPrimaryClip(android.content.ClipData.newPlainText("autamedica", text == null ? "" : text));
            return true;
        });
    }

    ActionResult pasteText(String text, int displayId, int windowId, String expectedPackage) throws Exception {
        ActionResult pkgError = checkPackageGuard(expectedPackage, displayId, windowId);
        if (pkgError != null) return pkgError;
        if (text != null) setClipboard(text);
        return onMain(() -> {
            AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
            if (root == null) return ActionResult.fail("no_active_window", "No active accessibility window");
            AccessibilityNodeInfo target = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
            boolean result = false;
            if (target != null && target.isEditable() && !target.isPassword()) {
                result = target.performAction(AccessibilityNodeInfo.ACTION_PASTE);
                target.recycle();
            }
            root.recycle();
            return result ? ActionResult.success() : ActionResult.fail("action_failed", "ACTION_PASTE returned false");
        });
    }

    private AccessibilityNodeInfo nodeAtPathOnTarget(String path, int displayId, int windowId) {
        AccessibilityNodeInfo node = resolveRootForTarget(displayId, windowId);
        if (node == null) return null;
        String[] parts = path.split("\\.");
        if (parts.length == 0 || !"0".equals(parts[0])) {
            node.recycle();
            return null;
        }
        for (int i = 1; i < parts.length; i++) {
            int index;
            try { index = Integer.parseInt(parts[i]); }
            catch (NumberFormatException error) { node.recycle(); return null; }
            if (index < 0 || index >= node.getChildCount()) { node.recycle(); return null; }
            AccessibilityNodeInfo child = node.getChild(index);
            node.recycle();
            node = child;
            if (node == null) return null;
        }
        return node;
    }

    ActionResult tapGuarded(float x, float y, int displayId, String expectedPackage) throws Exception {
        int targetDisplay = Math.max(0, displayId);
        ActionResult pkgError = checkPackageGuard(expectedPackage, targetDisplay, -1);
        if (pkgError != null) return pkgError;
        boolean ok = dispatchGestureBlocking(x, y, x, y, 80L, targetDisplay);
        return ok ? ActionResult.success(new JSONObject().put("displayId", targetDisplay))
            : ActionResult.fail("gesture_failed", "tap gesture failed");
    }

    ActionResult swipeGuarded(float x1, float y1, float x2, float y2, long durationMs, int displayId, String expectedPackage) throws Exception {
        int targetDisplay = Math.max(0, displayId);
        ActionResult pkgError = checkPackageGuard(expectedPackage, targetDisplay, -1);
        if (pkgError != null) return pkgError;
        boolean ok = dispatchGestureBlocking(x1, y1, x2, y2, durationMs, targetDisplay);
        return ok ? ActionResult.success(new JSONObject().put("displayId", targetDisplay))
            : ActionResult.fail("gesture_failed", "swipe gesture failed");
    }

    private static void applyGestureDisplayId(GestureDescription.Builder builder, int displayId) {
        if (Build.VERSION.SDK_INT >= 30 && displayId > 0) {
            builder.setDisplayId(displayId);
        }
    }

    private boolean dispatchGestureBlocking(float x1, float y1, float x2, float y2, long durationMs, int displayId) throws Exception {
        Path path = new Path();
        path.moveTo(x1, y1);
        path.lineTo(x2, y2);
        GestureDescription.Builder builder = new GestureDescription.Builder();
        applyGestureDisplayId(builder, displayId);
        builder.addStroke(new GestureDescription.StrokeDescription(path, 0, Math.max(20L, durationMs)));
        return runGesture(builder.build(), durationMs + 2500L);
    }

    private boolean dispatchDoubleTapBlocking(float x, float y, long intervalMs, int displayId) throws Exception {
        long tapMs = 55L;
        Path p1 = new Path();
        p1.moveTo(x, y);
        Path p2 = new Path();
        p2.moveTo(x, y);
        GestureDescription.Builder builder = new GestureDescription.Builder();
        applyGestureDisplayId(builder, displayId);
        builder.addStroke(new GestureDescription.StrokeDescription(p1, 0, tapMs));
        builder.addStroke(new GestureDescription.StrokeDescription(p2, tapMs + intervalMs, tapMs));
        return runGesture(builder.build(), tapMs * 2 + intervalMs + 2500L);
    }

    private boolean runGesture(GestureDescription gesture, long timeoutMs) throws Exception {
        CompletableFuture<Boolean> future = new CompletableFuture<>();
        boolean dispatched = onMain(() -> dispatchGesture(gesture, new GestureResultCallback() {
            @Override public void onCompleted(GestureDescription gestureDescription) {
                future.complete(true);
            }

            @Override public void onCancelled(GestureDescription gestureDescription) {
                future.complete(false);
            }
        }, mainHandler));
        if (!dispatched) return false;
        return future.get(Math.max(1500L, timeoutMs), TimeUnit.MILLISECONDS);
    }

    ActionResult typeTextGuarded(String text, int displayId, int windowId, String expectedPackage) throws Exception {
        return onMain(() -> {
            ActionResult pkgError = checkPackageGuardOnMain(expectedPackage, displayId, windowId);
            if (pkgError != null) return pkgError;
            AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
            if (root == null) return ActionResult.fail("no_active_window", "No active accessibility window");
            AccessibilityNodeInfo target = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
            boolean result = false;
            if (target != null && target.isEditable() && !target.isPassword()) {
                Bundle args = new Bundle();
                args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
                result = target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                target.recycle();
            }
            root.recycle();
            return result ? ActionResult.success() : ActionResult.fail("action_failed", "No focused editable input node");
        });
    }

    boolean globalAction(int action) throws Exception {
        return onMain(() -> performGlobalAction(action));
    }

    ActionResult globalActionGuarded(int action, String expectedPackage) throws Exception {
        ActionResult pkgError = checkPackageGuard(expectedPackage);
        if (pkgError != null) return pkgError;
        boolean ok = globalAction(action);
        return ok ? ActionResult.success() : ActionResult.fail("action_failed", "Global action returned false");
    }

    /**
     * Canonical global actions exposed by POST /v1/global_action (#1112). Index-aligned with
     * {@link #GLOBAL_ACTION_IDS} and {@link #GLOBAL_ACTION_MIN_SDK}. Reboot/shutdown are not
     * available to non-system apps; the supported path is power_dialog + tap on the system option.
     */
    static final String[] GLOBAL_ACTION_NAMES = {
        "back", "home", "recents", "notifications", "quick_settings",
        "power_dialog", "toggle_split_screen", "lock_screen", "screenshot",
        "dismiss_notification_shade"
    };
    static final int[] GLOBAL_ACTION_IDS = {
        GLOBAL_ACTION_BACK, GLOBAL_ACTION_HOME, GLOBAL_ACTION_RECENTS, GLOBAL_ACTION_NOTIFICATIONS,
        GLOBAL_ACTION_QUICK_SETTINGS, GLOBAL_ACTION_POWER_DIALOG, GLOBAL_ACTION_TOGGLE_SPLIT_SCREEN,
        GLOBAL_ACTION_LOCK_SCREEN, GLOBAL_ACTION_TAKE_SCREENSHOT, GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE
    };
    static final int[] GLOBAL_ACTION_MIN_SDK = {
        16, 16, 16, 16, 17,
        21, 24, 28, 28,
        31
    };

    /** Normalizes a requested global action name, resolving documented aliases. */
    static String normalizeGlobalActionName(String raw) {
        if (raw == null) return "";
        String n = raw.trim().toLowerCase(Locale.ROOT).replace('-', '_');
        switch (n) {
            case "take_screenshot": return "screenshot";
            case "lock": return "lock_screen";
            case "power":
            case "power_menu": return "power_dialog";
            default: return n;
        }
    }

    /** Index into {@link #GLOBAL_ACTION_NAMES} for a normalized name, or -1 if unknown. */
    static int globalActionIndex(String normalizedName) {
        for (int i = 0; i < GLOBAL_ACTION_NAMES.length; i++) {
            if (GLOBAL_ACTION_NAMES[i].equals(normalizedName)) return i;
        }
        return -1;
    }

    /** Global action names usable on a device running the given API level. */
    static List<String> supportedGlobalActionNames(int sdkInt) {
        List<String> out = new ArrayList<>();
        for (int i = 0; i < GLOBAL_ACTION_NAMES.length; i++) {
            if (sdkInt >= GLOBAL_ACTION_MIN_SDK[i]) out.add(GLOBAL_ACTION_NAMES[i]);
        }
        return out;
    }

    ActionResult globalActionByName(String name, String expectedPackage) throws Exception {
        if (name == null || name.trim().isEmpty()) {
            return ActionResult.fail("missing_action", "global_action requires 'name'");
        }
        int sdk = Build.VERSION.SDK_INT;
        String normalized = normalizeGlobalActionName(name);
        int idx = globalActionIndex(normalized);
        if (idx < 0) {
            return ActionResult.fail("unsupported_action", "Unknown global_action: " + name
                + ". Supported on this device: " + supportedGlobalActionNames(sdk));
        }
        if (sdk < GLOBAL_ACTION_MIN_SDK[idx]) {
            return ActionResult.fail("unsupported_api", normalized + " requires API "
                + GLOBAL_ACTION_MIN_SDK[idx] + "+ (device API " + sdk + ")");
        }
        return globalActionGuarded(GLOBAL_ACTION_IDS[idx], expectedPackage);
    }

    /**
     * Output size for a screenshot given the capture size, a scale factor and an optional max width
     * (0 = unbounded). Aspect ratio is preserved; never upscales.
     */
    static int[] computeScreenshotTargetSize(int srcW, int srcH, float scale, int maxWidth) {
        int w = Math.max(1, Math.round(srcW * scale));
        if (w > srcW) w = srcW;
        if (maxWidth > 0 && w > maxWidth) w = maxWidth;
        int h = Math.max(1, Math.round((float) srcH * w / Math.max(1, srcW)));
        return new int[]{w, h};
    }

    static float clampScreenshotScale(float raw) {
        if (Float.isNaN(raw) || Float.isInfinite(raw) || raw <= 0f) return 1.0f;
        return Math.max(0.25f, Math.min(1.0f, raw));
    }

    static int clampScreenshotQuality(int raw) {
        return Math.max(30, Math.min(100, raw));
    }

    static String normalizeScreenshotFormat(String raw) {
        if (raw == null) return "png";
        String f = raw.trim().toLowerCase(Locale.ROOT);
        if ("webp".equals(f)) return "webp";
        if ("jpeg".equals(f) || "jpg".equals(f)) return "jpeg";
        return "png";
    }

    ScreenshotPayload captureScreenshot(int displayId, float scale, String format, int quality, boolean fresh) throws Exception {
        return captureScreenshot(displayId, -1, scale, format, quality, fresh);
    }

    ScreenshotPayload captureScreenshot(int displayId, int windowId, float scale, String format, int quality, boolean fresh) throws Exception {
        return captureScreenshot(displayId, windowId, scale, format, quality, fresh, 0);
    }

    ScreenshotPayload captureScreenshot(int displayId, int windowId, float scale, String format, int quality,
                                        boolean fresh, int maxWidth) throws Exception {
        if (Build.VERSION.SDK_INT < 30) throw new IllegalStateException("Screenshots require Android 11 or newer");
        int targetDisplay = Math.max(Display.DEFAULT_DISPLAY, displayId);
        float clampedScale = clampScreenshotScale(scale);
        String fmt = normalizeScreenshotFormat(format);
        int q = clampScreenshotQuality(quality);
        int scalePct = Math.round(clampedScale * 100f);
        int maxW = Math.max(0, maxWidth);
        String cacheKey = targetDisplay + ":" + windowId + ":" + scalePct + ":" + fmt + ":" + q + ":" + maxW;
        long gen = eventBus.getGeneration();
        long now = SystemClock.uptimeMillis();

        if (!fresh) {
            CachedScreenshot prev = lastScreenshot;
            if (prev != null
                && prev.cacheKey.equals(cacheKey)
                && prev.generation == gen
                && (now - prev.capturedAtMs) <= SCREENSHOT_CACHE_TTL_MS) {
                ScreenshotPayload p = prev.payload;
                return new ScreenshotPayload(p.bytes, p.contentType, p.width, p.height,
                    p.sourceWidth, p.sourceHeight, true, gen);
            }
        }

        CompletableFuture<ScreenshotPayload> future = new CompletableFuture<>();
        TakeScreenshotCallback callback = new TakeScreenshotCallback() {
            @Override public void onSuccess(ScreenshotResult result) {
                HardwareBuffer buffer = result.getHardwareBuffer();
                Bitmap hardwareBitmap = null;
                Bitmap softwareBitmap = null;
                Bitmap scaledBitmap = null;
                try {
                    ColorSpace colorSpace = result.getColorSpace();
                    hardwareBitmap = Bitmap.wrapHardwareBuffer(buffer, colorSpace);
                    if (hardwareBitmap == null) throw new IllegalStateException("Screenshot bitmap unavailable");
                    softwareBitmap = hardwareBitmap.copy(Bitmap.Config.ARGB_8888, false);
                    if (softwareBitmap == null) throw new IllegalStateException("Screenshot software copy failed");

                    Bitmap toEncode = softwareBitmap;
                    int srcW = softwareBitmap.getWidth();
                    int srcH = softwareBitmap.getHeight();
                    int[] target = computeScreenshotTargetSize(srcW, srcH, clampedScale, maxW);
                    if (target[0] != srcW || target[1] != srcH) {
                        scaledBitmap = Bitmap.createScaledBitmap(softwareBitmap, target[0], target[1], true);
                        toEncode = scaledBitmap;
                    }

                    Bitmap.CompressFormat compressFormat;
                    String contentType;
                    if ("webp".equals(fmt)) {
                        compressFormat = Bitmap.CompressFormat.WEBP_LOSSY;
                        contentType = "image/webp";
                    } else if ("jpeg".equals(fmt)) {
                        compressFormat = Bitmap.CompressFormat.JPEG;
                        contentType = "image/jpeg";
                    } else {
                        compressFormat = Bitmap.CompressFormat.PNG;
                        contentType = "image/png";
                    }

                    ByteArrayOutputStream output = new ByteArrayOutputStream(
                        "png".equals(fmt) ? 131072 : 32768
                    );
                    toEncode.compress(compressFormat, "png".equals(fmt) ? 100 : q, output);
                    long postGen = eventBus.getGeneration();
                    ScreenshotPayload payload = new ScreenshotPayload(
                        output.toByteArray(),
                        contentType,
                        toEncode.getWidth(),
                        toEncode.getHeight(),
                        srcW,
                        srcH,
                        false,
                        postGen
                    );
                    lastScreenshot = new CachedScreenshot(cacheKey, postGen, SystemClock.uptimeMillis(), payload);
                    future.complete(payload);
                } catch (Throwable error) {
                    future.completeExceptionally(error);
                } finally {
                    if (scaledBitmap != null && scaledBitmap != softwareBitmap) scaledBitmap.recycle();
                    if (softwareBitmap != null) softwareBitmap.recycle();
                    if (hardwareBitmap != null) hardwareBitmap.recycle();
                    buffer.close();
                }
            }

            @Override public void onFailure(int errorCode) {
                future.completeExceptionally(new IllegalStateException("Android screenshot failed: " + errorCode));
            }
        };

        onMain(() -> {
            if (windowId > 0 && Build.VERSION.SDK_INT >= 34) {
                takeScreenshotOfWindow(windowId, screenshotExecutor, callback);
            } else {
                takeScreenshot(targetDisplay, screenshotExecutor, callback);
            }
            return true;
        });
        return future.get(12, TimeUnit.SECONDS);
    }

    // ---- Template Engine & Study Mode bridge helpers (#1090) ----

    boolean isScreenInteractive() {
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        return power != null && power.isInteractive();
    }

    boolean isDeviceLocked() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isKeyguardLocked();
    }

    void showFlowOverlay(long timeoutMs, Runnable onStop) {
        FlowOverlayController controller = flowOverlay;
        if (controller == null) {
            synchronized (this) {
                if (flowOverlay == null) {
                    flowOverlay = new FlowOverlayController(this);
                }
                controller = flowOverlay;
            }
        }
        controller.show(timeoutMs, onStop);
    }

    void hideFlowOverlay() {
        FlowOverlayController controller = flowOverlay;
        if (controller != null) {
            controller.hide();
        }
    }

    List<TemplateModel.UiNode> captureTemplateNodes(int displayId, int windowId) throws Exception {
        return onMain(() -> {
            AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
            if (root == null) return Collections.emptyList();
            List<TemplateModel.UiNode> out = new ArrayList<>();
            try {
                String rootPkg = safe(root.getPackageName());
                collectTemplateNodesRecursive(root, "0", rootPkg, 0, "", false, out);
            } finally {
                root.recycle();
            }
            return out;
        });
    }

    private void collectTemplateNodesRecursive(
            AccessibilityNodeInfo node,
            String path,
            String fallbackPkg,
            int depth,
            String inheritedRowSubtitle,
            boolean inheritedRowGroupMarker,
            List<TemplateModel.UiNode> out) {
        if (node == null || depth > 24 || out.size() >= 600) return;

        boolean isPassword = node.isPassword();
        boolean clickable = node.isClickable();
        boolean editable = node.isEditable();
        boolean checkable = node.isCheckable();
        boolean scrollable = node.isScrollable();
        String viewId = safe(node.getViewIdResourceName());
        String text = isPassword ? "" : safe(node.getText()).trim();
        String desc = isPassword ? "" : safe(node.getContentDescription()).trim();
        String hint = isPassword ? "" : safe(node.getHintText()).trim();
        String stateDesc = (Build.VERSION.SDK_INT >= 30 && !isPassword)
            ? safe(node.getStateDescription()).trim()
            : "";
        String subtitle = "";
        boolean hasGroupMarker = ElementSelectorResolver.containsWhatsAppGroupMarker(viewId, desc, text);

        boolean isRowContainer = clickable && !isPassword && node.getChildCount() > 0 && node.getChildCount() <= 16;
        if (isRowContainer) {
            String[] rowSummary = summarizeRowChildren(node, 0);
            if (text.isEmpty() && !rowSummary[0].isEmpty()) {
                text = rowSummary[0];
            }
            if (!rowSummary[1].isEmpty()) {
                subtitle = rowSummary[1];
            }
            if ("1".equals(rowSummary[2])) {
                hasGroupMarker = true;
            }
        }

        if (ElementSelectorResolver.isRowTitleViewId(viewId)) {
            if (subtitle.isEmpty() && !inheritedRowSubtitle.isEmpty()) {
                subtitle = inheritedRowSubtitle;
            }
            if (inheritedRowGroupMarker) {
                hasGroupMarker = true;
            }
        }

        String nextInheritedSubtitle = (isRowContainer && !subtitle.isEmpty()) ? subtitle : inheritedRowSubtitle;
        boolean nextInheritedGroupMarker = isRowContainer ? (hasGroupMarker || inheritedRowGroupMarker) : inheritedRowGroupMarker;

        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        String pkg = safe(node.getPackageName());
        if (pkg.isEmpty()) pkg = fallbackPkg;

        boolean meaningful = clickable || node.isLongClickable() || editable || checkable
            || scrollable || !viewId.isEmpty() || !text.isEmpty() || !desc.isEmpty();
        if (meaningful) {
            out.add(new TemplateModel.UiNode(
                path,
                pkg,
                simpleClassName(node.getClassName()),
                viewId,
                text,
                desc,
                hint,
                stateDesc,
                new int[]{bounds.left, bounds.top, bounds.right, bounds.bottom},
                node.isVisibleToUser(),
                node.isEnabled(),
                clickable,
                node.isLongClickable(),
                editable,
                checkable,
                node.isChecked(),
                node.isSelected(),
                scrollable,
                isPassword,
                subtitle,
                hasGroupMarker
            ));
        }

        int childCount = node.getChildCount();
        for (int i = 0; i < childCount && out.size() < 600; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            try {
                collectTemplateNodesRecursive(
                    child, path + "." + i, pkg, depth + 1,
                    nextInheritedSubtitle, nextInheritedGroupMarker, out
                );
            } finally {
                child.recycle();
            }
        }
    }

    private String[] summarizeRowChildren(AccessibilityNodeInfo parent, int depth) {
        String title = "";
        String subtitle = "";
        boolean groupMarker = false;
        if (parent == null || depth > 3) return new String[]{"", "", "0"};

        int count = parent.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo child = parent.getChild(i);
            if (child == null) continue;
            try {
                String id = safe(child.getViewIdResourceName()).toLowerCase(Locale.ROOT);
                String desc = child.isPassword() ? "" : safe(child.getContentDescription()).trim();
                String txt = child.isPassword() ? "" : safe(child.getText()).trim();
                if (ElementSelectorResolver.containsWhatsAppGroupMarker(id, desc, txt)) {
                    groupMarker = true;
                }
                if (!txt.isEmpty()) {
                    if (id.contains("row_name") || id.contains("title") || title.isEmpty()) {
                        if (title.isEmpty()) title = txt;
                        else if (subtitle.isEmpty() && !txt.equals(title)) subtitle = txt;
                    } else if (id.contains("row_sub") || id.contains("subtitle") || id.contains("status") || subtitle.isEmpty()) {
                        if (!txt.equals(title) && subtitle.isEmpty()) subtitle = txt;
                    }
                }
                if (child.getChildCount() > 0 && depth < 3) {
                    String[] nested = summarizeRowChildren(child, depth + 1);
                    if (title.isEmpty() && !nested[0].isEmpty()) title = nested[0];
                    if (subtitle.isEmpty() && !nested[1].isEmpty() && !nested[1].equals(title)) subtitle = nested[1];
                    if ("1".equals(nested[2])) groupMarker = true;
                }
            } finally {
                child.recycle();
            }
        }
        return new String[]{title, subtitle, groupMarker ? "1" : "0"};
    }

    boolean clickTemplateNodePath(String path, int displayId, int windowId) {
        if (path == null || path.isEmpty()) return false;
        try {
            return Boolean.TRUE.equals(onMain(() -> {
                AccessibilityNodeInfo node = nodeAtPathOnTarget(path, displayId, windowId);
                if (node == null) return false;
                try {
                    return clickNodeOrAncestor(node);
                } finally {
                    node.recycle();
                }
            }));
        } catch (Exception ignored) {
            return false;
        }
    }

    boolean longClickTemplateNodePath(String path, int displayId, int windowId) {
        if (path == null || path.isEmpty()) return false;
        try {
            return Boolean.TRUE.equals(onMain(() -> {
                AccessibilityNodeInfo node = nodeAtPathOnTarget(path, displayId, windowId);
                if (node == null) return false;
                try {
                    return longClickNodeOrAncestor(node);
                } finally {
                    node.recycle();
                }
            }));
        } catch (Exception ignored) {
            return false;
        }
    }

    boolean setTextTemplateNodePath(String path, String value, int displayId, int windowId) {
        if (path == null || path.isEmpty()) return false;
        try {
            return Boolean.TRUE.equals(onMain(() -> {
                AccessibilityNodeInfo node = nodeAtPathOnTarget(path, displayId, windowId);
                if (node == null) return false;
                try {
                    Bundle args = new Bundle();
                    args.putCharSequence(
                        AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                        value == null ? "" : value
                    );
                    boolean ok = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                    if (!ok) {
                        node.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                        ok = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                    }
                    return ok;
                } finally {
                    node.recycle();
                }
            }));
        } catch (Exception ignored) {
            return false;
        }
    }

    boolean scrollTemplateDirection(boolean forward, int displayId, int windowId) {
        return scrollTemplateDirection(forward, "", displayId, windowId);
    }

    boolean scrollTemplateDirection(boolean forward, String preferredItemViewId, int displayId, int windowId) {
        try {
            return Boolean.TRUE.equals(onMain(() -> {
                AccessibilityNodeInfo root = resolveRootForTarget(displayId, windowId);
                if (root == null) return false;
                AccessibilityNodeInfo target = null;
                try {
                    String preferred = preferredItemViewId != null ? preferredItemViewId.trim() : "";
                    if (!preferred.isEmpty()) {
                        target = findVerticalScrollableAncestorOfViewId(root, preferred, 0);
                    } else {
                        target = findBestScrollableNode(root, 0, true);
                    }
                    if (target == null) return false;
                    return performDirectionalScroll(target, forward ? "forward" : "backward");
                } finally {
                    if (target != null && target != root) target.recycle();
                    root.recycle();
                }
            }));
        } catch (Exception ignored) {
            return false;
        }
    }

    boolean tapTemplateCoordinate(float x, float y, int displayId) {
        try {
            return dispatchGestureBlocking(x, y, x, y, 80L, displayId);
        } catch (Exception ignored) {
            return false;
        }
    }
}
