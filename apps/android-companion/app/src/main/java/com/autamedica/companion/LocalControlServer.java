package com.autamedica.companion;

import android.accessibilityservice.AccessibilityService;
import android.app.ActivityOptions;
import android.app.KeyguardManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Display;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Authenticated HTTP/1.1 keep-alive control server (Companion Execution Engine 7.0).
 *
 * Always listens on loopback (127.0.0.1:PORT) and dynamically binds an additional listener
 * strictly on a validated Tailscale IPv4 address (100.64.0.0/10) when present. CDP remains
 * loopback-only. Hosted independently of AccessibilityControlService so health, WebView/CDP,
 * SecureVault, NotificationListener v2, EventBus, and HITL state machine stay reachable even
 * if MIUI/Android unbinds Accessibility.
 */
final class LocalControlServer {
    private static final int PORT = BuildConfig.CONTROL_PORT;
    private static final ThreadLocal<Boolean> CURRENT_KEEP_ALIVE = new ThreadLocal<>();
    private static final ThreadLocal<TailscaleNetworkPolicy.ListenerKind> CURRENT_LISTENER_KIND = new ThreadLocal<>();
    private final Context appContext;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ControlBridgeListenerManager listenerManager;

    LocalControlServer(Context context) {
        this.appContext = context.getApplicationContext();
        this.listenerManager = new ControlBridgeListenerManager(
            PORT,
            TailscaleNetworkPolicy::discoverTailscaleBindAddress,
            null,
            ControlBridgeListenerManager.DEFAULT_POLL_INTERVAL_MS,
            this::handle,
            new ControlBridgeListenerManager.LogSink() {
                @Override public void warn(String message) {
                    android.util.Log.w("AutamedicaCompanion", message);
                }

                @Override public void error(String message, Throwable error) {
                    android.util.Log.e("AutamedicaCompanion", message, error);
                }
            }
        );
    }

    void start() {
        listenerManager.start();
    }

    void stop() {
        listenerManager.stop();
    }

    boolean isListening() {
        return listenerManager.isLoopbackListening();
    }

    boolean isLoopbackListening() {
        return listenerManager.isLoopbackListening();
    }

    boolean isTailscaleListening() {
        return listenerManager.isTailscaleListening();
    }

    String getTailscaleBindHost() {
        return listenerManager.getTailscaleBindHost();
    }

    private <T> T onMain(Callable<T> work) throws Exception {
        if (Looper.myLooper() == Looper.getMainLooper()) return work.call();
        CompletableFuture<T> future = new CompletableFuture<>();
        mainHandler.post(() -> {
            try { future.complete(work.call()); }
            catch (Throwable error) { future.completeExceptionally(error); }
        });
        return future.get(8, TimeUnit.SECONDS);
    }

    private void handle(Socket socket, TailscaleNetworkPolicy.ListenerKind kind) {
        BridgeHttpFraming.handleSocket(
            socket,
            kind,
            listenerManager::isRunning,
            () -> SecureVault.get(appContext, "control_token", ""),
            (method, path, query, body, output, keepAlive) -> {
                CURRENT_KEEP_ALIVE.set(keepAlive);
                CURRENT_LISTENER_KIND.set(kind);
                try {
                    dispatchRequest(method, path, query, body, output);
                } finally {
                    CURRENT_KEEP_ALIVE.remove();
                    CURRENT_LISTENER_KIND.remove();
                }
            },
            message -> android.util.Log.w("AutamedicaCompanion", message)
        );
    }

    static boolean shouldKeepAlive(String httpVersion, String connectionHeaderLower) {
        return BridgeHttpFraming.shouldKeepAlive(httpVersion, connectionHeaderLower);
    }

    private AccessibilityControlService requireA11y(OutputStream output) throws Exception {
        AccessibilityControlService a11y = AccessibilityControlService.getInstance();
        if (a11y != null) return a11y;
        respondJson(output, 503, new JSONObject()
            .put("ok", false)
            .put("accessibility", false)
            .put("reason", "accessibility_unbound")
            .put("recoveryAction", "POST /v1/recovery/accessibility_settings")
            .put("error", "AccessibilityControlService is not connected; WebView/CDP/Vault remain available while you re-enable Accessibility."));
        return null;
    }

    private boolean requireLoopbackForShizuku(OutputStream output) throws Exception {
        if (ShizukuBridgePolicy.isExecutionAllowed(CURRENT_LISTENER_KIND.get())) {
            return true;
        }
        respondJson(output, 403, new JSONObject()
            .put("ok", false)
            .put("reason", "loopback_only")
            .put("error", "Shizuku control and exec endpoints are restricted to loopback (127.0.0.1)"));
        return false;
    }

    private void dispatchRequest(
            String method,
            String path,
            Map<String, String> query,
            byte[] body,
            OutputStream output) throws Exception {
        AccessibilityControlService a11yOpt = AccessibilityControlService.getInstance();
        CompanionEventBus bus = CompanionEventBus.shared();

        if ("GET".equals(method) && "/v1/health".equals(path)) {
            JSONObject result = new JSONObject();
            result.put("ok", true);
            result.put("apiVersion", 10);
            result.put("versionName", BuildConfig.VERSION_NAME);
            result.put("engine", "Companion Execution Engine 7.0 (Autonomous & Full A11y)");
            result.put("accessibility", a11yOpt != null);
            result.put("degradedReason", a11yOpt == null ? "accessibility_unbound" : "");
            result.put("serverHostedBy", CompanionBridgeHost.hostOwnerLabel());
            result.put("bind", "127.0.0.1");
            result.put("port", PORT);
            result.put("loopbackListening", isLoopbackListening());
            result.put("tailscaleListening", isTailscaleListening());
            result.put("tailscaleBind", getTailscaleBindHost());
            result.put("tailscalePort", PORT);
            result.put("cdpBind", "127.0.0.1");
            result.put("cdpPort", LocalCdpProxy.PORT);
            result.put("cdpLoopbackOnly", true);
            result.put("browserEngine", "Android System WebView / Chromium");
            result.put("internetPermission", true);
            result.put("browserActivityReady", BrowserActivity.isReady());
            result.put("cdpProxyListening", CompanionBridgeHost.isCdpListening());
            result.put("webViewDevToolsSocketAvailable", CompanionBridgeHost.isWebViewSocketAvailable());
            result.put("notificationListenerConnected", CompanionNotificationListener.isConnected());
            result.put("screenInteractive", isScreenInteractive());
            result.put("deviceLocked", isDeviceLocked());
            result.put("ignoringBatteryOptimizations", isIgnoringBatteryOptimizations());
            result.put("runtimeServiceRunning", CompanionRuntimeService.isRunning());
            result.put("shizuku", ShizukuBridgeManager.shared().statusJson());
            result.put("nativeCapabilities", NativeCapabilitiesManager.shared().healthSummary());
            result.put("hitlState", ExecutionStateMachine.shared().getContext().state.name());
            JSONArray globalActions = new JSONArray();
            for (String name : AccessibilityControlService.supportedGlobalActionNames(Build.VERSION.SDK_INT)) {
                globalActions.put(name);
            }
            result.put("globalActions", globalActions);
            boolean wakeAvailable = ScreenWakeController.isAvailable(appContext);
            result.put("wakeAvailable", wakeAvailable);
            result.put("wake", new JSONObject()
                .put("available", wakeAvailable)
                .put("endpoint", "POST /v1/wake")
                .put("globalActionAlias", "wake")
                .put("wakeLockHeld", ScreenWakeController.isWakeLockHeld())
                .put("requiresAccessibility", false));
            result.put("screenshotDefault", new JSONObject()
                .put("format", ScreenshotRequestOptions.DEFAULT_FORMAT)
                .put("quality", ScreenshotRequestOptions.DEFAULT_QUALITY)
                .put("maxWidth", ScreenshotRequestOptions.DEFAULT_MAX_WIDTH)
                .put("fullParam", "full=1"));
            result.put("eventBusSeq", bus.getLatestSeq());
            result.put("uiGeneration", bus.getGeneration());
            result.put("capabilities", new JSONArray()
                .put("fgs_decoupled_server").put("ui_deep").put("ui_compact").put("multi_window")
                .put("set_text").put("click_text").put("click_any_text").put("node_action")
                .put("keyboard_control").put("drag").put("pinch").put("paste")
                .put("batch").put("batch_v4").put("batch_v5").put("auto_heal")
                .put("wait_idle").put("wait_gone").put("assert_text").put("native_gate_detection")
                .put("browser_snapshot").put("browser_state").put("browser_wait").put("browser_nav")
                .put("runtime_control").put("screen_telemetry").put("guarded_global_actions")
                .put("multi_display").put("multi_display_gestures").put("window_screenshot")
                .put("http_keepalive").put("vault_memory_cache")
                .put("fast_screenshot_webp").put("screenshot_cache")
                .put("compose_deep_walk").put("compose_full_semantics").put("viewport_filter").put("visible_filter")
                .put("transactional_snapshot").put("scroll_path").put("scroll_until")
                .put("ime_action").put("long_press").put("double_tap")
                .put("wait_for_text").put("assert_package").put("event_bus")
                .put("notifications_v2").put("hitl_notification_actions")
                .put("hitl_state_machine").put("sqlite_checkpoints")
                .put("passive_gate_detection").put("session_persistence_v2")
                .put("feature_flags").put("structured_run_logging")
                .put("template_engine").put("study_mode_redacted")
                .put("runtime_template_factory").put("template_registry_sqlite")
                .put("study_session_recorder").put("batch_template_executor")
                .put("study_touch_recording").put("live_batch_progress")
                .put("multi_app_chains").put("phase_authorization_resume")
                .put("flow_dedup_sqlite").put("whatsapp_forward_groups")
                .put("global_actions_v2").put("wake")
                .put("screenshot_compressed_default").put("notifications_recent_dedup")
                .put("shizuku_persistent").put("shizuku_exec_loopback_only")
                .put("native_battery").put("native_wakelock").put("native_wifi")
                .put("native_notifications").put("native_clipboard").put("native_dialog")
                .put("native_camera").put("native_location").put("native_job_scheduler")
                .put("native_toast").put("native_vibrate").put("native_approval")
                .put("native_audit"));
            respondJson(output, 200, result);
            return;
        }
        if ("GET".equals(method) && "/v1/shizuku/status".equals(path)) {
            respondJson(output, 200, ShizukuBridgeManager.shared().statusJson().put("ok", true));
            return;
        }
        // --- Native 12 capabilities GET endpoints (#1322) ---
        if ("GET".equals(method) && "/v1/native/battery".equals(path)) {
            respondNative(output, NativeCapabilitiesManager.shared().getBatteryInfo());
            return;
        }
        if ("GET".equals(method) && "/v1/native/wakelock".equals(path)) {
            respondNative(output, NativeCapabilitiesManager.shared().getWakeLockStatus());
            return;
        }
        if ("GET".equals(method) && "/v1/native/wifi".equals(path)) {
            respondNative(output, NativeCapabilitiesManager.shared().getWifiInfo());
            return;
        }
        if ("GET".equals(method) && "/v1/native/notifications".equals(path)) {
            respondNative(output, NativeCapabilitiesManager.shared().listOwnNotifications());
            return;
        }
        if ("GET".equals(method) && "/v1/native/clipboard".equals(path)) {
            boolean reqApproval = isTruthy(query.get("require_approval"));
            String reason = query.getOrDefault("approval_reason", "");
            respondNative(output, NativeCapabilitiesManager.shared().readClipboard(reqApproval, reason));
            return;
        }
        if ("GET".equals(method) && "/v1/native/camera/list".equals(path)) {
            respondNative(output, NativeCapabilitiesManager.shared().listCameras());
            return;
        }
        if ("GET".equals(method) && "/v1/native/camera/photo".equals(path)) {
            long t0 = SystemClock.uptimeMillis();
            String photoId = query.getOrDefault("id", "").trim();
            if (!NativeCapabilityPolicy.isValidPhotoId(photoId)) {
                NativeCapabilitiesManager.shared().recordExternalAudit(
                    NativeCapabilityPolicy.CAP_CAMERA, "download_photo", false,
                    NativeCapabilityPolicy.ERR_INVALID_ARGUMENT,
                    SystemClock.uptimeMillis() - t0, false
                );
                respondJson(output, 400, new JSONObject()
                    .put("ok", false)
                    .put("capability", NativeCapabilityPolicy.CAP_CAMERA)
                    .put("reason", NativeCapabilityPolicy.ERR_INVALID_ARGUMENT)
                    .put("error", "Parámetro 'id' de foto inválido"));
                return;
            }
            byte[] photoBytes = NativeCapabilitiesManager.shared().readCapturedPhoto(photoId);
            if (photoBytes == null) {
                NativeCapabilitiesManager.shared().recordExternalAudit(
                    NativeCapabilityPolicy.CAP_CAMERA, "download_photo", false,
                    NativeCapabilityPolicy.ERR_NOT_FOUND,
                    SystemClock.uptimeMillis() - t0, false
                );
                respondJson(output, 404, new JSONObject()
                    .put("ok", false)
                    .put("capability", NativeCapabilityPolicy.CAP_CAMERA)
                    .put("reason", NativeCapabilityPolicy.ERR_NOT_FOUND)
                    .put("error", "Foto no encontrada: " + photoId));
                return;
            }
            NativeCapabilitiesManager.shared().recordExternalAudit(
                NativeCapabilityPolicy.CAP_CAMERA, "download_photo", true, "ok",
                SystemClock.uptimeMillis() - t0, false
            );
            respond(output, 200, "image/jpeg", photoBytes);
            return;
        }
        if ("GET".equals(method) && "/v1/native/location".equals(path)) {
            JSONObject locArgs = new JSONObject();
            if (query.containsKey("accuracy")) locArgs.put("accuracy", query.get("accuracy"));
            if (query.containsKey("timeout_ms")) locArgs.put("timeout_ms", parseLong(query.get("timeout_ms"), 0L));
            if (query.containsKey("max_age_ms")) locArgs.put("max_age_ms", parseLong(query.get("max_age_ms"), 0L));
            if (isTruthy(query.get("fallback_last_known"))) locArgs.put("fallback_last_known", true);
            if (isTruthy(query.get("require_approval"))) locArgs.put("require_approval", true);
            if (query.containsKey("approval_reason")) locArgs.put("approval_reason", query.get("approval_reason"));
            respondNative(output, NativeCapabilitiesManager.shared().getLocation(locArgs));
            return;
        }
        if ("GET".equals(method) && "/v1/native/jobs".equals(path)) {
            int limit = (int) parseLong(query.get("limit"), 50L);
            respondNative(output, NativeCapabilitiesManager.shared().listJobs(limit));
            return;
        }
        if ("GET".equals(method) && "/v1/native/approval/status".equals(path)) {
            respondNative(output, NativeCapabilitiesManager.shared().getApprovalStatus());
            return;
        }
        if ("GET".equals(method) && "/v1/native/permissions".equals(path)) {
            respondNative(output, NativeCapabilitiesManager.shared().getPermissionsStatus());
            return;
        }
        if ("GET".equals(method) && "/v1/native/audit".equals(path)) {
            int limit = (int) parseLong(query.get("limit"), 50L);
            String capFilter = query.getOrDefault("capability", "");
            respondNative(output, NativeCapabilitiesManager.shared().getAuditLog(limit, capFilter));
            return;
        }
        if ("GET".equals(method) && "/v1/displays".equals(path)) {
            respondJson(output, 200, new JSONObject().put("ok", true).put("displays", listDisplays(a11yOpt)));
            return;
        }
        if ("GET".equals(method) && "/v1/windows".equals(path)) {
            AccessibilityControlService a11y = requireA11y(output);
            if (a11y == null) return;
            int displayId = (int) parseLong(query.get("display_id"), 0L);
            respondJson(output, 200, a11y.listWindows(displayId));
            return;
        }
        if ("GET".equals(method) && "/v1/templates".equals(path)) {
            respond(output, 200, "application/json; charset=utf-8",
                TemplateFlowCoordinator.shared().listTemplatesJson().getBytes(StandardCharsets.UTF_8));
            return;
        }
        if ("GET".equals(method) && "/v1/templates/export".equals(path)) {
            try {
                String optionalId = query.getOrDefault("id", "");
                respond(output, 200, "application/json; charset=utf-8",
                    TemplateFlowCoordinator.shared().exportTemplatesJson(optionalId).getBytes(StandardCharsets.UTF_8));
            } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                respondJson(output, regErr.httpStatus, new JSONObject()
                    .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
            }
            return;
        }
        if ("GET".equals(method) && path.startsWith("/v1/templates/") && path.indexOf('/', "/v1/templates/".length()) < 0) {
            String templateId = path.substring("/v1/templates/".length()).trim();
            try {
                respond(output, 200, "application/json; charset=utf-8",
                    TemplateFlowCoordinator.shared().getTemplateJson(templateId).getBytes(StandardCharsets.UTF_8));
            } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                respondJson(output, regErr.httpStatus, new JSONObject()
                    .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
            }
            return;
        }
        if ("GET".equals(method) && "/v1/study/capture".equals(path)) {
            AccessibilityControlService a11y = requireA11y(output);
            if (a11y == null) return;
            int displayId = (int) parseLong(query.get("display_id"), 0L);
            int windowId = (int) parseLong(query.get("window_id"), -1L);
            String json = TemplateFlowCoordinator.shared().captureStudyModeJson(displayId, windowId);
            int status = json.contains("\"ok\":true") ? 200 : 503;
            respond(output, status, "application/json; charset=utf-8", json.getBytes(StandardCharsets.UTF_8));
            return;
        }
        if ("GET".equals(method) && "/v1/study/session/current".equals(path)) {
            respond(output, 200, "application/json; charset=utf-8",
                TemplateFlowCoordinator.shared().getStudySessionJson().getBytes(StandardCharsets.UTF_8));
            return;
        }
        if ("GET".equals(method) && "/v1/runs/status".equals(path)) {
            respond(output, 200, "application/json; charset=utf-8",
                TemplateFlowCoordinator.shared().getRunStatusJson().getBytes(StandardCharsets.UTF_8));
            return;
        }
        if ("GET".equals(method) && "/v1/chains/status".equals(path)) {
            respond(output, 200, "application/json; charset=utf-8",
                TemplateFlowCoordinator.shared().getChainStatusJson().getBytes(StandardCharsets.UTF_8));
            return;
        }
        if ("GET".equals(method) && "/v1/dedup/list".equals(path)) {
            String flowId = query.getOrDefault("flow_id", "");
            int limit = (int) parseLong(query.get("limit"), 100L);
            respond(output, 200, "application/json; charset=utf-8",
                TemplateFlowCoordinator.shared().listDedupJson(flowId, limit).getBytes(StandardCharsets.UTF_8));
            return;
        }
        if ("GET".equals(method) && ("/v1/ui".equals(path) || "/v1/ui/compact".equals(path))) {
            AccessibilityControlService a11y = requireA11y(output);
            if (a11y == null) return;
            boolean compact = "/v1/ui/compact".equals(path)
                || "1".equals(query.get("compact"))
                || "true".equalsIgnoreCase(query.get("compact"));
            int displayId = (int) parseLong(query.get("display_id"), 0L);
            int windowId = (int) parseLong(query.get("window_id"), -1L);
            boolean viewportOnly = isTruthy(query.get("viewport_only"));
            boolean visibleOnly = isTruthy(query.get("visible_only"));
            boolean allWindows = isTruthy(query.get("all_windows"));
            JSONObject result = compact
                ? a11y.getCompactUi(displayId, viewportOnly, visibleOnly, allWindows, windowId)
                : a11y.getUiTree(displayId, windowId);
            respondJson(output, 200, result);
            return;
        }
        if ("GET".equals(method) && "/v1/ui/gate_check".equals(path)) {
            AccessibilityControlService a11y = requireA11y(output);
            if (a11y == null) return;
            int displayId = (int) parseLong(query.get("display_id"), 0L);
            respondJson(output, 200, a11y.checkNativeUiGate(displayId));
            return;
        }
        if ("GET".equals(method) && "/v1/events/recent".equals(path)) {
            long sinceSeq = parseLong(query.get("since_seq"), 0L);
            int limit = (int) parseLong(query.get("limit"), 50L);
            Set<String> types = CompanionEventBus.parseTypes(query.get("types"));
            String pkg = query.getOrDefault("package", "");
            respondJson(output, 200, getRecentEvents(sinceSeq, limit, types, pkg));
            return;
        }
        if ("GET".equals(method) && "/v1/browser/state".equals(path)) {
            respondJson(output, 200, BrowserActivity.getState());
            return;
        }
        if ("GET".equals(method) && "/v1/browser/snapshot".equals(path)) {
            boolean includeHidden = isTruthy(query.get("all"));
            String snapScript = "(function(){"
                + "const includeHidden=" + (includeHidden ? "true" : "false") + ";"
                + "function uniqSel(e){"
                + "if(e.id)return '#'+CSS.escape(e.id);"
                + "const tid=e.getAttribute('data-testid')||e.getAttribute('data-test');"
                + "if(tid)return '[data-testid=\"'+tid.replace(/\"/g,'\\\\\"')+'\"]';"
                + "if(e.name&&document.querySelectorAll(e.tagName.toLowerCase()+'[name=\"'+e.name.replace(/\"/g,'\\\\\"')+'\"]').length===1)"
                + "return e.tagName.toLowerCase()+'[name=\"'+e.name.replace(/\"/g,'\\\\\"')+'\"]';"
                + "const parts=[];let cur=e;"
                + "while(cur&&cur.nodeType===1&&parts.length<5){"
                + "if(cur.id){parts.unshift('#'+CSS.escape(cur.id));break;}"
                + "const tag=cur.tagName.toLowerCase();"
                + "let idx=1,sib=cur;while((sib=sib.previousElementSibling)){if(sib.tagName===cur.tagName)idx++;}"
                + "parts.unshift(tag+':nth-of-type('+idx+')');cur=cur.parentElement;"
                + "}return parts.join(' > ');}"
                + "const raw=[...document.querySelectorAll('input,textarea,select,button,a,[contenteditable=\"true\"],[role=button],[role=checkbox],[role=radio],[role=textbox],[role=combobox],[role=tab],[role=menuitem],[role=switch]')];"
                + "const out=[];"
                + "for(let i=0;i<raw.length&&out.length<250;i++){"
                + "const e=raw[i];const r=e.getBoundingClientRect();"
                + "const st=window.getComputedStyle(e);"
                + "const vis=r.width>0&&r.height>0&&st.visibility!=='hidden'&&st.display!=='none';"
                + "if(!includeHidden&&!vis)continue;"
                + "const lbl=(e.labels&&e.labels[0]?e.labels[0].innerText:'')||e.getAttribute('aria-label')||e.placeholder||e.innerText||'';"
                + "out.push({ref:'w'+(out.length+1),tag:e.tagName.toLowerCase(),type:e.type||e.getAttribute('role')||'',selector:uniqSel(e),label:lbl.trim().slice(0,120),value:(e.type==='password'?'[redacted]':(e.value||e.textContent||'')).trim().slice(0,120),checked:Boolean(e.checked||e.getAttribute('aria-checked')==='true'),disabled:Boolean(e.disabled||e.getAttribute('aria-disabled')==='true'),visible:vis});"
                + "}return JSON.stringify(out);})()";
            JSONObject state = BrowserActivity.getState();
            JSONObject snapshot = new JSONObject();
            snapshot.put("ok", true);
            snapshot.put("url", state.optString("url", ""));
            snapshot.put("title", state.optString("title", ""));
            snapshot.put("value", BrowserActivity.evaluate(snapScript));
            respondJson(output, 200, snapshot);
            return;
        }
        if ("GET".equals(method) && "/v1/packages".equals(path)) {
            respondJson(output, 200, new JSONObject().put("ok", true).put("packages", listPackages()));
            return;
        }
        if ("GET".equals(method) && "/v1/device".equals(path)) {
            JSONObject result = getDeviceInfo();
            result.put("ok", true);
            respondJson(output, 200, result);
            return;
        }
        if ("GET".equals(method) && "/v1/clipboard".equals(path)) {
            boolean reqApproval = isTruthy(query.get("require_approval"));
            String reason = query.getOrDefault("approval_reason", "");
            respondNative(output, NativeCapabilitiesManager.shared().readClipboard(reqApproval, reason));
            return;
        }
        if ("GET".equals(method) && "/v1/notifications/recent".equals(path)) {
            int limit = (int) parseLong(query.get("limit"), 50L);
            boolean full = isTruthy(query.get("full"));
            respondJson(output, 200, new JSONObject()
                .put("ok", true)
                .put("connected", CompanionNotificationListener.isConnected())
                .put("mode", full ? "full" : "compact_dedup")
                .put("notifications", full
                    ? CompanionNotificationListener.getRecent(limit)
                    : CompanionNotificationListener.getRecentCompact(limit)));
            return;
        }
        if ("GET".equals(method) && "/v1/notifications/active".equals(path)) {
            int limit = (int) parseLong(query.get("limit"), 50L);
            respondJson(output, 200, new JSONObject()
                .put("ok", true)
                .put("connected", CompanionNotificationListener.isConnected())
                .put("notifications", CompanionNotificationListener.getActive(limit)));
            return;
        }
        if ("GET".equals(method) && "/v1/vault/names".equals(path)) {
            JSONArray names = new JSONArray();
            for (String name : SecureVault.names(appContext)) {
                if (!"control_token".equals(name)) names.put(name);
            }
            respondJson(output, 200, new JSONObject().put("names", names));
            return;
        }
        if ("GET".equals(method) && "/v1/execution/state".equals(path)) {
            int logLimit = (int) parseLong(query.get("logs"), 25L);
            respondJson(output, 200, buildExecutionStateJson(logLimit));
            return;
        }
        if ("GET".equals(method) && "/v1/browser/gate_check".equals(path)) {
            HumanGateDetector.PageObservation obs = BrowserActivity.capturePassiveObservation();
            HumanGateDetector.GateSignal signal = HumanGateDetector.inspect(obs);
            respondJson(output, 200, new JSONObject()
                .put("ok", true)
                .put("detected", signal.detected)
                .put("kind", signal.kind.name())
                .put("matchedRule", signal.matchedRule)
                .put("url", signal.url)
                .put("summary", signal.summary));
            return;
        }
        if ("GET".equals(method) && "/v1/session/status".equals(path)) {
            WebSessionManager.SessionSnapshot snap = BrowserActivity.getSessionManager(appContext).getStatus();
            respondJson(output, 200, new JSONObject()
                .put("ok", true)
                .put("lastUrl", snap.lastUrl)
                .put("lastOrigin", snap.lastOrigin)
                .put("lastFlushedAtMs", snap.lastFlushedAtMs)
                .put("hasRestorableSession", snap.hasRestorableSession)
                .put("trackedOriginsCount", snap.trackedOriginsCount));
            return;
        }
        if ("GET".equals(method) && "/v1/config/flags".equals(path)) {
            JSONObject flagsJson = new JSONObject();
            for (Map.Entry<String, Boolean> entry : CompanionFeatureFlags.shared().snapshot().entrySet()) {
                flagsJson.put(entry.getKey(), entry.getValue());
            }
            respondJson(output, 200, new JSONObject().put("ok", true).put("flags", flagsJson));
            return;
        }
        if ("GET".equals(method) && "/v1/screenshot".equals(path)) {
            AccessibilityControlService a11y = requireA11y(output);
            if (a11y == null) return;
            int displayId = (int) parseLong(query.get("display_id"), 0L);
            int windowId = (int) parseLong(query.get("window_id"), -1L);
            ScreenshotRequestOptions opts = ScreenshotRequestOptions.fromQuery(query);
            boolean fresh = isTruthy(query.get("fresh"));
            AccessibilityControlService.ScreenshotPayload shot = a11y.captureScreenshot(
                displayId, windowId, opts.scale, opts.format, opts.quality, fresh, opts.maxWidth);
            String extraHeaders = "X-Screenshot-Cached: " + (shot.cached ? "1" : "0") + "\r\n"
                + "X-Screenshot-Width: " + shot.width + "\r\n"
                + "X-Screenshot-Height: " + shot.height + "\r\n"
                + "X-Screenshot-Source-Width: " + shot.sourceWidth + "\r\n"
                + "X-Screenshot-Source-Height: " + shot.sourceHeight + "\r\n"
                + "X-Screenshot-Full: " + (opts.full ? "1" : "0") + "\r\n"
                + "X-Ui-Generation: " + shot.generation + "\r\n";
            respondWithHeaders(output, 200, shot.contentType, extraHeaders, shot.bytes);
            return;
        }

        if ("POST".equals(method)) {
            String bodyStr = body.length == 0 ? "{}" : new String(body, StandardCharsets.UTF_8);
            JSONObject args = new JSONObject(bodyStr);
            switch (path) {
                // --- Non-Accessibility endpoints (always available) ---
                case "/v1/vault/put": {
                    String vaultName = args.getString("name");
                    String vaultValue = args.getString("value");
                    if ("control_token".equals(vaultName) || vaultValue.length() > 32768)
                        throw new IllegalArgumentException("Invalid or protected vault entry");
                    SecureVault.put(appContext, vaultName, vaultValue);
                    respondJson(output, 200, new JSONObject().put("ok", true));
                    return;
                }
                case "/v1/vault/get": {
                    String getName = args.getString("name");
                    respondJson(output, 200, new JSONObject()
                        .put("name", getName)
                        .put("value", SecureVault.get(appContext, getName, null)));
                    return;
                }
                case "/v1/vault/delete": {
                    String deleteName = args.getString("name");
                    if ("control_token".equals(deleteName)) throw new IllegalArgumentException("Protected vault entry");
                    SecureVault.delete(appContext, deleteName);
                    respondJson(output, 200, new JSONObject().put("ok", true));
                    return;
                }
                case "/v1/events/wait": {
                    long sinceSeq = args.optLong("since_seq", bus.getLatestSeq());
                    Set<String> types = parseTypeSet(args);
                    String pkg = args.optString("package", "");
                    String text = args.optString("text", "");
                    long timeoutMs = args.optLong("timeout_ms", 5000);
                    JSONObject waitRes = waitForEvent(sinceSeq, types, pkg, text, timeoutMs);
                    respondJson(output, waitRes.optBoolean("ok") ? 200 : 408, waitRes);
                    return;
                }
                case "/v1/clipboard":
                case "/v1/native/clipboard": {
                    respondNative(output, NativeCapabilitiesManager.shared().writeClipboard(args));
                    return;
                }
                // --- Native 12 capabilities POST endpoints (#1322) ---
                case "/v1/native/wakelock/acquire": {
                    respondNative(output, NativeCapabilitiesManager.shared().acquireWakeLock(args));
                    return;
                }
                case "/v1/native/wakelock/release": {
                    respondNative(output, NativeCapabilitiesManager.shared().releaseWakeLock());
                    return;
                }
                case "/v1/native/notifications/post": {
                    respondNative(output, NativeCapabilitiesManager.shared().postNotification(args));
                    return;
                }
                case "/v1/native/notifications/cancel": {
                    respondNative(output, NativeCapabilitiesManager.shared().cancelNotification(args));
                    return;
                }
                case "/v1/native/dialog": {
                    respondNative(output, NativeCapabilitiesManager.shared().showDialog(args));
                    return;
                }
                case "/v1/native/camera/capture": {
                    respondNative(output, NativeCapabilitiesManager.shared().capturePhoto(args));
                    return;
                }
                case "/v1/native/location": {
                    respondNative(output, NativeCapabilitiesManager.shared().getLocation(args));
                    return;
                }
                case "/v1/native/jobs/schedule": {
                    respondNative(output, NativeCapabilitiesManager.shared().scheduleJob(args));
                    return;
                }
                case "/v1/native/jobs/cancel": {
                    String jid = args.optString("job_id", args.optString("id", ""));
                    boolean all = args.optBoolean("all", false);
                    respondNative(output, NativeCapabilitiesManager.shared().cancelJob(jid, all));
                    return;
                }
                case "/v1/native/toast": {
                    respondNative(output, NativeCapabilitiesManager.shared().showToast(args));
                    return;
                }
                case "/v1/native/vibrate": {
                    respondNative(output, NativeCapabilitiesManager.shared().vibrate(args));
                    return;
                }
                case "/v1/native/vibrate/cancel": {
                    respondNative(output, NativeCapabilitiesManager.shared().cancelVibrate());
                    return;
                }
                case "/v1/native/approval":
                case "/v1/native/fingerprint": {
                    respondNative(output, NativeCapabilitiesManager.shared().requestApproval(args));
                    return;
                }
                case "/v1/native/permissions/request": {
                    respondNative(output, NativeCapabilitiesManager.shared().requestRuntimePermissions(args));
                    return;
                }
                case "/v1/runtime/start": {
                    boolean ok = CompanionRuntimeService.start(appContext);
                    respondJson(output, ok ? 200 : 409, new JSONObject()
                        .put("ok", ok)
                        .put("runtimeServiceRunning", CompanionRuntimeService.isRunning() || ok));
                    return;
                }
                case "/v1/runtime/stop": {
                    boolean ok = CompanionRuntimeService.stop(appContext);
                    respondJson(output, ok ? 200 : 409, new JSONObject()
                        .put("ok", ok)
                        .put("runtimeServiceRunning", false));
                    return;
                }
                case "/v1/recovery/accessibility_settings": {
                    boolean notified = CompanionRuntimeService.notifyAccessibilityUnbound(appContext);
                    boolean opened = openAccessibilitySettings();
                    respondJson(output, 200, new JSONObject()
                        .put("ok", opened || notified)
                        .put("settingsOpened", opened)
                        .put("notificationPosted", notified));
                    return;
                }
                case "/v1/shizuku/reconnect": {
                    if (!requireLoopbackForShizuku(output)) return;
                    long waitMs = args.optLong("timeout_ms", ShizukuBridgePolicy.RECONNECT_WAIT_DEFAULT_MS);
                    respondJson(output, 200, ShizukuBridgeManager.shared().reconnect(waitMs));
                    return;
                }
                case "/v1/shizuku/request_permission": {
                    if (!requireLoopbackForShizuku(output)) return;
                    respondJson(output, 200, ShizukuBridgeManager.shared().requestPermission());
                    return;
                }
                case "/v1/shizuku/exec": {
                    if (!requireLoopbackForShizuku(output)) return;
                    String command = args.has("command") && !args.isNull("command")
                        ? args.optString("command", "")
                        : "";
                    try {
                        ShizukuBridgePolicy.validateCommand(command);
                    } catch (IllegalArgumentException invalid) {
                        respondJson(output, 400, new JSONObject()
                            .put("ok", false)
                            .put("reason", "invalid_command")
                            .put("error", invalid.getMessage()));
                        return;
                    }
                    int timeoutMs = args.optInt("timeout_ms", ShizukuBridgePolicy.DEFAULT_TIMEOUT_MS);
                    int maxOutputBytes = args.optInt("max_output_bytes", ShizukuBridgePolicy.DEFAULT_MAX_OUTPUT_BYTES);
                    ShizukuBridgeManager.ExecResult execResult = ShizukuBridgeManager.shared()
                        .execShell(command, timeoutMs, maxOutputBytes);
                    respondJson(output, execResult.httpStatus, execResult.payload);
                    return;
                }
                case "/v1/notifications/action": {
                    String key = args.optString("key", "");
                    int actionIdx = args.optInt("action_index", -1);
                    String replyText = args.has("reply_text") && !args.isNull("reply_text") ? args.optString("reply_text", null) : null;
                    JSONObject res = CompanionNotificationListener.invokeAction(key, actionIdx, replyText);
                    respondJson(output, res.optBoolean("ok") ? 200 : 409, res);
                    return;
                }
                case "/v1/notifications/dismiss": {
                    boolean ok = CompanionNotificationListener.dismiss(args.optString("key", ""));
                    respondJson(output, ok ? 200 : 409, new JSONObject().put("ok", ok));
                    return;
                }
                case "/v1/open": {
                    String packageName = args.getString("package");
                    if (!packageName.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+"))
                        throw new IllegalArgumentException("invalid package name");
                    int displayId = args.optInt("display_id", 0);
                    boolean dispatched = openApp(packageName, displayId);
                    if (!dispatched) {
                        respondJson(output, 409, new JSONObject().put("ok", false).put("displayId", Math.max(0, displayId)));
                        return;
                    }
                    if (a11yOpt != null && displayId <= 0) {
                        String activePkg = "";
                        long deadline = SystemClock.uptimeMillis() + 700L;
                        while (SystemClock.uptimeMillis() < deadline) {
                            try {
                                activePkg = a11yOpt.getActivePackageOnTarget(0, -1);
                            } catch (Exception ignored) {}
                            if (packageName.equals(activePkg)) break;
                            SystemClock.sleep(100L);
                        }
                        if (!packageName.equals(activePkg)) {
                            respondJson(output, 409, new JSONObject()
                                .put("ok", false)
                                .put("reason", "background_launch_blocked")
                                .put("requestedPackage", packageName)
                                .put("activePackage", activePkg == null ? "" : activePkg)
                                .put("displayId", Math.max(0, displayId))
                                .put("hint", "Habilitá 'Mostrar ventanas emergentes en segundo plano' (MIUIOP 10021) para Autamedica Companion en Ajustes MIUI."));
                            return;
                        }
                        respondJson(output, 200, new JSONObject()
                            .put("ok", true)
                            .put("displayId", Math.max(0, displayId))
                            .put("activePackage", activePkg));
                        return;
                    }
                    respondJson(output, 200, new JSONObject().put("ok", true).put("displayId", Math.max(0, displayId)));
                    return;
                }
                case "/v1/url": {
                    String url = args.getString("url");
                    if (url.length() > 2048) throw new IllegalArgumentException("URL too long");
                    boolean ok = openUrl(url);
                    respondJson(output, ok ? 200 : 409, new JSONObject().put("ok", ok));
                    return;
                }
                case "/v1/browser/navigate": {
                    String browserUrl = args.getString("url");
                    if (!(browserUrl.startsWith("https://") || browserUrl.startsWith("http://")))
                        throw new IllegalArgumentException("Only http and https URLs are supported");
                    boolean ok = openBrowser(browserUrl);
                    respondJson(output, ok ? 200 : 409, new JSONObject().put("ok", ok));
                    return;
                }
                case "/v1/browser/evaluate": {
                    String script = args.getString("script");
                    if (script.length() > 1024 * 1024) throw new IllegalArgumentException("Script too long");
                    respondJson(output, 200, new JSONObject().put("value", BrowserActivity.evaluate(script)));
                    return;
                }
                case "/v1/browser/click": {
                    String clickSelector = args.getString("selector");
                    if (clickSelector.length() > 1000) throw new IllegalArgumentException("Selector too long");
                    String clickScript = "(function(){const e=document.querySelector(" + JSONObject.quote(clickSelector) + ");if(!e)return false;e.click();return true})()";
                    respondJson(output, 200, new JSONObject().put("ok", "true".equals(BrowserActivity.evaluate(clickScript))));
                    return;
                }
                case "/v1/browser/fill": {
                    String fillSelector = args.getString("selector");
                    String fillValue = args.getString("value");
                    if (fillSelector.length() > 1000 || fillValue.length() > 10000) throw new IllegalArgumentException("Input too long");
                    String fillScript = "(function(){const e=document.querySelector(" + JSONObject.quote(fillSelector) + ");if(!e)return false;const p=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;const d=Object.getOwnPropertyDescriptor(p,'value');if(d&&d.set)d.set.call(e," + JSONObject.quote(fillValue) + ");else e.value=" + JSONObject.quote(fillValue) + ";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()";
                    respondJson(output, 200, new JSONObject().put("ok", "true".equals(BrowserActivity.evaluate(fillScript))));
                    return;
                }
                case "/v1/browser/back": {
                    boolean ok = BrowserActivity.goBack();
                    respondJson(output, ok ? 200 : 409, new JSONObject().put("ok", ok));
                    return;
                }
                case "/v1/browser/forward": {
                    boolean ok = BrowserActivity.goForward();
                    respondJson(output, ok ? 200 : 409, new JSONObject().put("ok", ok));
                    return;
                }
                case "/v1/browser/reload": {
                    boolean ok = BrowserActivity.reloadPage();
                    respondJson(output, ok ? 200 : 409, new JSONObject().put("ok", ok));
                    return;
                }
                case "/v1/browser/wait": {
                    String waitSelector = args.optString("selector", "").trim();
                    String waitText = args.optString("text", "").trim();
                    long timeoutMs = Math.max(200L, Math.min(20000L, args.optLong("timeout_ms", 8000L)));
                    long waitStart = SystemClock.uptimeMillis();
                    long deadline = waitStart + timeoutMs;
                    boolean matched = false;
                    while (SystemClock.uptimeMillis() <= deadline) {
                        if (BrowserActivity.isReady()) {
                            String checkScript;
                            if (!waitSelector.isEmpty()) {
                                checkScript = "(function(){const e=document.querySelector(" + JSONObject.quote(waitSelector) + ");if(!e)return false;const r=e.getBoundingClientRect();const st=window.getComputedStyle(e);return r.width>0&&r.height>0&&st.visibility!=='hidden'&&st.display!=='none';})()";
                            } else if (!waitText.isEmpty()) {
                                checkScript = "(function(){const b=document.body?document.body.innerText:'';return b.toLowerCase().includes(" + JSONObject.quote(waitText.toLowerCase(Locale.ROOT)) + ");})()";
                            } else {
                                checkScript = "(function(){return document.readyState==='complete';})()";
                            }
                            if ("true".equals(BrowserActivity.evaluate(checkScript))) {
                                matched = true;
                                break;
                            }
                        }
                        Thread.sleep(150L);
                    }
                    JSONObject state = BrowserActivity.getState();
                    state.put("ok", matched);
                    state.put("matched", matched);
                    state.put("elapsedMs", SystemClock.uptimeMillis() - waitStart);
                    if (!matched) state.put("reason", "timeout");
                    respondJson(output, matched ? 200 : 408, state);
                    return;
                }
                case "/v1/execution/transition": {
                    handleExecutionTransition(output, args);
                    return;
                }
                case "/v1/session/flush": {
                    WebSessionManager mgr = BrowserActivity.getSessionManager(appContext);
                    mgr.flushNow(System.currentTimeMillis());
                    WebSessionManager.SessionSnapshot snap = mgr.getStatus();
                    respondJson(output, 200, new JSONObject()
                        .put("ok", true)
                        .put("lastUrl", snap.lastUrl)
                        .put("lastFlushedAtMs", snap.lastFlushedAtMs));
                    return;
                }
                case "/v1/config/flags": {
                    JSONObject incoming = args.has("flags") ? args.getJSONObject("flags") : args;
                    java.util.Iterator<String> keys = incoming.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        if (CompanionFeatureFlags.shared().isKnownFlag(k)) {
                            CompanionFeatureFlags.shared().setEnabled(k, incoming.getBoolean(k));
                        }
                    }
                    JSONObject updated = new JSONObject();
                    for (Map.Entry<String, Boolean> entry : CompanionFeatureFlags.shared().snapshot().entrySet()) {
                        updated.put(entry.getKey(), entry.getValue());
                    }
                    respondJson(output, 200, new JSONObject().put("ok", true).put("flags", updated));
                    return;
                }

                // --- Accessibility-backed endpoints ---
                case "/v1/click": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.clickTarget(
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package"), args.optBoolean("strict_generation", false),
                        args.optBoolean("auto_heal", false)
                    ));
                    return;
                }
                case "/v1/node_action": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    String actionName = args.optString("node_action", args.optString("action_name", args.optString("action", "")));
                    respondAction(output, a11y.performNodeAction(
                        actionName,
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package"), args.optBoolean("strict_generation", false),
                        args.optBoolean("auto_heal", false),
                        args
                    ));
                    return;
                }
                case "/v1/click_text": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.clickText(
                        args.optString("text", ""), args.optString("view_id", ""),
                        args.optLong("timeout_ms", 3000),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/click_any_text": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.clickAnyText(
                        parseStringList(args, "texts"), args.optString("view_id", ""),
                        args.optLong("timeout_ms", 3000),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/wait_for_text": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.waitForText(
                        args.optString("text", ""), args.optString("view_id", ""),
                        optStr(args, "expected_package"),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        args.optLong("timeout_ms", 5000)
                    ));
                    return;
                }
                case "/v1/wait_gone": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.waitGone(
                        args.optString("text", ""), args.optString("view_id", ""),
                        optStr(args, "expected_package"),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        args.optLong("timeout_ms", 5000)
                    ));
                    return;
                }
                case "/v1/wait_idle": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.waitIdle(
                        args.optLong("quiet_ms", 300L), args.optLong("timeout_ms", 5000L)
                    ));
                    return;
                }
                case "/v1/assert_text": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.assertText(
                        args.optString("text", ""), args.optString("view_id", ""),
                        optStr(args, "expected_package"),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        args.optBoolean("exists", true)
                    ));
                    return;
                }
                case "/v1/assert_package": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.assertPackage(
                        args.optString("package", args.optString("expected_package", "")),
                        args.optInt("display_id", 0),
                        args.optLong("timeout_ms", 0)
                    ));
                    return;
                }
                case "/v1/scroll": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.scroll(
                        args.optString("direction", "forward"),
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package"), args.optBoolean("strict_generation", false),
                        args.optBoolean("auto_heal", false)
                    ));
                    return;
                }
                case "/v1/scroll_until": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.scrollUntil(
                        args.optString("text", ""), args.optString("view_id", ""),
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        args.optString("direction", "forward"),
                        args.optInt("max_scrolls", 8), args.optLong("delay_ms", 220),
                        args.optBoolean("click", false),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/ime_action": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.imeAction(
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package"), args.optBoolean("strict_generation", false),
                        args.optBoolean("auto_heal", false)
                    ));
                    return;
                }
                case "/v1/keyboard/hide": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.keyboardControl(args.optString("mode", "pulse_hide")));
                    return;
                }
                case "/v1/long_press": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    Double x = args.has("x") ? args.getDouble("x") : null;
                    Double y = args.has("y") ? args.getDouble("y") : null;
                    respondAction(output, a11y.longPress(
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        x, y, args.optLong("duration_ms", 650),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package"), args.optBoolean("strict_generation", false),
                        args.optBoolean("auto_heal", false)
                    ));
                    return;
                }
                case "/v1/double_tap": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    Double x = args.has("x") ? args.getDouble("x") : null;
                    Double y = args.has("y") ? args.getDouble("y") : null;
                    respondAction(output, a11y.doubleTap(
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        x, y, args.optLong("interval_ms", 90),
                        args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package"), args.optBoolean("strict_generation", false),
                        args.optBoolean("auto_heal", false)
                    ));
                    return;
                }
                case "/v1/paste": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    String pasteText = args.has("text") ? args.optString("text", "") : null;
                    if (pasteText != null && pasteText.length() > 32768) throw new IllegalArgumentException("text too long");
                    respondAction(output, a11y.pasteText(
                        pasteText, args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/tap": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.tapGuarded(
                        (float) args.getDouble("x"), (float) args.getDouble("y"),
                        args.optInt("display_id", 0), optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/type": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    String text = args.optString("text", "");
                    if (text.length() > 32768) throw new IllegalArgumentException("text too long");
                    respondAction(output, a11y.typeTextGuarded(
                        text, args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/set_text": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    String setTextVal = args.optString("text", "");
                    if (setTextVal.length() > 32768) throw new IllegalArgumentException("text too long");
                    respondAction(output, a11y.setTextTarget(
                        optStr(args, "path"), optStr(args, "ref"), optStr(args, "snapshot_id"),
                        setTextVal, args.optInt("display_id", 0), args.optInt("window_id", -1),
                        optStr(args, "expected_package"), args.optBoolean("strict_generation", false),
                        args.optBoolean("auto_heal", false)
                    ));
                    return;
                }
                case "/v1/swipe": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.swipeGuarded(
                        (float) args.getDouble("x1"), (float) args.getDouble("y1"),
                        (float) args.getDouble("x2"), (float) args.getDouble("y2"),
                        Math.max(50, Math.min(5000, args.optLong("duration_ms", 350))),
                        args.optInt("display_id", 0), optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/drag": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.drag(
                        (float) args.getDouble("x1"), (float) args.getDouble("y1"),
                        (float) args.getDouble("x2"), (float) args.getDouble("y2"),
                        args.optLong("hold_ms", 350L), args.optLong("duration_ms", 500L),
                        args.optInt("display_id", 0), optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/pinch": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.pinch(
                        (float) args.getDouble("cx"), (float) args.getDouble("cy"),
                        (float) args.getDouble("start_radius"), (float) args.getDouble("end_radius"),
                        args.optLong("duration_ms", 400L),
                        args.optInt("display_id", 0), optStr(args, "expected_package")
                    ));
                    return;
                }
                case "/v1/wake": {
                    JSONObject wake = wakeScreen(args);
                    respondJson(output, wake.optBoolean("ok") ? 200 : 409, wake);
                    return;
                }
                case "/v1/global_action": {
                    String globalName = args.optString("name", args.optString("action", ""));
                    if ("wake".equals(globalName.trim().toLowerCase(Locale.ROOT))) {
                        // Not an accessibility global action; served by the wake-lock path so it works without A11y.
                        JSONObject wake = wakeScreen(args);
                        respondJson(output, wake.optBoolean("ok") ? 200 : 409, wake);
                        return;
                    }
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.globalActionByName(globalName, optStr(args, "expected_package")));
                    return;
                }
                case "/v1/back": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.globalActionGuarded(
                        AccessibilityService.GLOBAL_ACTION_BACK, optStr(args, "expected_package")));
                    return;
                }
                case "/v1/home": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.globalActionGuarded(
                        AccessibilityService.GLOBAL_ACTION_HOME, optStr(args, "expected_package")));
                    return;
                }
                case "/v1/recents": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    respondAction(output, a11y.globalActionGuarded(
                        AccessibilityService.GLOBAL_ACTION_RECENTS, optStr(args, "expected_package")));
                    return;
                }
                case "/v1/notifications": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    boolean ok = a11y.globalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS);
                    respondJson(output, ok ? 200 : 409, new JSONObject().put("ok", ok));
                    return;
                }
                case "/v1/batch": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    handleBatch(a11y, output, args);
                    return;
                }
                case "/v1/templates": {
                    try {
                        JSONObject created = TemplateFlowCoordinator.shared().createTemplateFromBridge(args);
                        respondJson(output, 201, created);
                    } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                        respondJson(output, regErr.httpStatus, new JSONObject()
                            .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
                    }
                    return;
                }
                case "/v1/templates/import": {
                    try {
                        String imported = TemplateFlowCoordinator.shared().importTemplatesFromBridge(args);
                        respond(output, 200, "application/json; charset=utf-8", imported.getBytes(StandardCharsets.UTF_8));
                    } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                        respondJson(output, regErr.httpStatus, new JSONObject()
                            .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
                    }
                    return;
                }
                case "/v1/templates/run": {
                    try {
                        JSONObject runResult = TemplateFlowCoordinator.shared().startRunFromBridge(args);
                        String reason = runResult.optString("reason", "");
                        int status = "accessibility_unavailable".equals(reason) ? 503
                            : "already_running".equals(reason) ? 409
                            : "template_not_found".equals(reason) ? 404
                            : 200;
                        respondJson(output, status, runResult);
                    } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                        respondJson(output, regErr.httpStatus, new JSONObject()
                            .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
                    }
                    return;
                }
                case "/v1/study/session/start": {
                    respond(output, 200, "application/json; charset=utf-8",
                        TemplateFlowCoordinator.shared().startStudySession(args).getBytes(StandardCharsets.UTF_8));
                    return;
                }
                case "/v1/study/session/snapshot": {
                    AccessibilityControlService a11y = requireA11y(output);
                    if (a11y == null) return;
                    String json = TemplateFlowCoordinator.shared().captureStudySessionSnapshot(args);
                    int status = json.contains("\"ok\":true") ? 200 : 409;
                    respond(output, status, "application/json; charset=utf-8", json.getBytes(StandardCharsets.UTF_8));
                    return;
                }
                case "/v1/study/session/stop": {
                    respond(output, 200, "application/json; charset=utf-8",
                        TemplateFlowCoordinator.shared().stopStudySessionJson().getBytes(StandardCharsets.UTF_8));
                    return;
                }
                case "/v1/chains/run": {
                    try {
                        JSONObject chainResult = TemplateFlowCoordinator.shared().startChainFromBridge(args);
                        String reason = chainResult.optString("reason", "");
                        int status = "accessibility_unavailable".equals(reason) ? 503
                            : "already_running".equals(reason) ? 409
                            : 200;
                        respondJson(output, status, chainResult);
                    } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                        respondJson(output, regErr.httpStatus, new JSONObject()
                            .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
                    }
                    return;
                }
                case "/v1/chains/resume": {
                    try {
                        JSONObject resumeResult = TemplateFlowCoordinator.shared().resumeChainFromBridge(args);
                        String reason = resumeResult.optString("reason", "");
                        int status = "accessibility_unavailable".equals(reason) ? 503
                            : "already_running".equals(reason) ? 409
                            : "checkpoint_not_found".equals(resumeResult.optString("state", "")) ? 404
                            : 200;
                        respondJson(output, status, resumeResult);
                    } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                        respondJson(output, regErr.httpStatus, new JSONObject()
                            .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
                    }
                    return;
                }
                case "/v1/runs/stop": {
                    String source = args.optString("source", "remote_bridge");
                    boolean requested = TemplateFlowCoordinator.shared().stopActiveRun(source);
                    respondJson(output, 200, new JSONObject()
                        .put("ok", true)
                        .put("stopRequested", requested)
                        .put("status", new JSONObject(TemplateFlowCoordinator.shared().getRunStatusJson())));
                    return;
                }
                case "/v1/dedup/clear": {
                    String flowId = args.optString("flow_id", "").trim();
                    boolean all = args.optBoolean("all", false);
                    if (!all && flowId.isEmpty()) {
                        respondJson(output, 400, new JSONObject()
                            .put("ok", false)
                            .put("reason", "flow_id_or_all_required")
                            .put("error", "Indicá flow_id no vacío o all=true explícitamente para limpiar todo el registro anti-duplicado."));
                        return;
                    }
                    int cleared = TemplateFlowCoordinator.shared().clearDedup(flowId, all);
                    respondJson(output, 200, new JSONObject()
                        .put("ok", true)
                        .put("cleared", cleared)
                        .put("remaining", TemplateFlowCoordinator.shared().getDedupCount()));
                    return;
                }
                default:
                    if (path.startsWith("/v1/templates/") && path.endsWith("/run")) {
                        String idPart = path.substring("/v1/templates/".length(), path.length() - "/run".length()).trim();
                        if (!idPart.isEmpty() && idPart.indexOf('/') < 0) {
                            try {
                                JSONObject runResult = TemplateFlowCoordinator.shared().startRunByIdFromBridge(idPart, args);
                                String reason = runResult.optString("reason", "");
                                int status = "accessibility_unavailable".equals(reason) ? 503
                                    : "already_running".equals(reason) ? 409
                                    : "template_not_found".equals(reason) ? 404
                                    : 200;
                                respondJson(output, status, runResult);
                            } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                                respondJson(output, regErr.httpStatus, new JSONObject()
                                    .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
                            }
                            return;
                        }
                    }
                    respond(output, 404, "application/json", jsonError("unknown endpoint"));
                    return;
            }
        }
        if ("PUT".equals(method) && path.startsWith("/v1/templates/") && path.indexOf('/', "/v1/templates/".length()) < 0) {
            String templateId = path.substring("/v1/templates/".length()).trim();
            String bodyStr = body.length == 0 ? "{}" : new String(body, StandardCharsets.UTF_8);
            JSONObject args = new JSONObject(bodyStr);
            try {
                JSONObject updated = TemplateFlowCoordinator.shared().updateTemplateFromBridge(templateId, args);
                respondJson(output, 200, updated);
            } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                respondJson(output, regErr.httpStatus, new JSONObject()
                    .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
            }
            return;
        }
        if ("DELETE".equals(method) && path.startsWith("/v1/native/jobs/") && path.indexOf('/', "/v1/native/jobs/".length()) < 0) {
            String jobId = path.substring("/v1/native/jobs/".length()).trim();
            respondNative(output, NativeCapabilitiesManager.shared().cancelJob(jobId, false));
            return;
        }
        if ("DELETE".equals(method) && path.startsWith("/v1/templates/") && path.indexOf('/', "/v1/templates/".length()) < 0) {
            String templateId = path.substring("/v1/templates/".length()).trim();
            try {
                JSONObject deleted = TemplateFlowCoordinator.shared().deleteTemplateFromBridge(templateId);
                respondJson(output, 200, deleted);
            } catch (RuntimeTemplateRegistry.RegistryException regErr) {
                respondJson(output, regErr.httpStatus, new JSONObject()
                    .put("ok", false).put("reason", regErr.reason).put("error", regErr.getMessage()));
            }
            return;
        }
        respond(output, 404, "application/json", jsonError("unknown endpoint"));
    }

    private void handleBatch(AccessibilityControlService a11y, OutputStream output, JSONObject args) throws Exception {
        long batchStart = SystemClock.uptimeMillis();
        JSONArray steps = args.getJSONArray("steps");
        if (steps.length() > 60) throw new IllegalArgumentException("batch max 60 steps");

        String batchExpectedPkg = optStr(args, "expected_package");
        String activeSnapshotId = optStr(args, "snapshot_id");
        boolean batchStrictGen = args.optBoolean("strict_generation", false);
        boolean batchAutoHeal = args.optBoolean("auto_heal", false);
        int batchDisplayId = args.optInt("display_id", 0);
        int batchWindowId = args.optInt("window_id", -1);

        if (batchExpectedPkg != null) {
            AccessibilityControlService.ActionResult preGuard = a11y.checkPackageGuard(batchExpectedPkg, batchDisplayId, batchWindowId);
            if (preGuard != null) {
                JSONObject out = preGuard.toJson(CompanionEventBus.shared().getGeneration());
                out.put("results", new JSONArray());
                out.put("executedSteps", 0);
                out.put("totalElapsedMs", SystemClock.uptimeMillis() - batchStart);
                respondJson(output, 409, out);
                return;
            }
        }

        JSONArray results = new JSONArray();
        boolean allOk = true;
        String failReason = "";

        for (int i = 0; i < steps.length(); i++) {
            JSONObject step = steps.getJSONObject(i);
            String action = step.getString("action");
            String stepPkg = step.has("expected_package") ? optStr(step, "expected_package") : batchExpectedPkg;
            String stepSnap = step.has("snapshot_id") ? optStr(step, "snapshot_id") : activeSnapshotId;
            boolean stepStrict = step.has("strict_generation") ? step.optBoolean("strict_generation", false) : batchStrictGen;
            boolean stepAutoHeal = step.has("auto_heal") ? step.optBoolean("auto_heal", false) : batchAutoHeal;
            int stepDisplayId = step.has("display_id") ? step.optInt("display_id", 0) : batchDisplayId;
            int stepWindowId = step.has("window_id") ? step.optInt("window_id", -1) : batchWindowId;

            long stepStart = SystemClock.uptimeMillis();
            JSONObject stepRes = new JSONObject().put("action", action);
            AccessibilityControlService.ActionResult actionResult = null;
            boolean stepOk = false;

            switch (action) {
                case "open": {
                    String pkg = step.getString("package");
                    if (!pkg.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+"))
                        throw new IllegalArgumentException("invalid package name");
                    stepOk = openApp(pkg, stepDisplayId);
                    if (stepOk && step.optBoolean("update_expected_package", false)) {
                        batchExpectedPkg = pkg;
                    }
                    break;
                }
                case "assert_package": {
                    actionResult = a11y.assertPackage(
                        step.optString("package", stepPkg == null ? "" : stepPkg),
                        stepDisplayId,
                        step.optLong("timeout_ms", 0)
                    );
                    break;
                }
                case "assert_text": {
                    actionResult = a11y.assertText(
                        step.optString("text", ""), step.optString("view_id", ""),
                        stepPkg, stepDisplayId, stepWindowId, step.optBoolean("exists", true)
                    );
                    break;
                }
                case "wait_for_text": {
                    actionResult = a11y.waitForText(
                        step.optString("text", ""), step.optString("view_id", ""),
                        stepPkg, stepDisplayId, stepWindowId, step.optLong("timeout_ms", 5000)
                    );
                    break;
                }
                case "wait_gone": {
                    actionResult = a11y.waitGone(
                        step.optString("text", ""), step.optString("view_id", ""),
                        stepPkg, stepDisplayId, stepWindowId, step.optLong("timeout_ms", 5000)
                    );
                    break;
                }
                case "wait_idle": {
                    actionResult = a11y.waitIdle(
                        step.optLong("quiet_ms", 300L), step.optLong("timeout_ms", 5000L)
                    );
                    break;
                }
                case "tap": {
                    actionResult = a11y.tapGuarded(
                        (float) step.getDouble("x"), (float) step.getDouble("y"), stepDisplayId, stepPkg
                    );
                    break;
                }
                case "click": {
                    actionResult = a11y.clickTarget(
                        optStr(step, "path"), optStr(step, "ref"), stepSnap,
                        stepDisplayId, stepWindowId, stepPkg, stepStrict, stepAutoHeal
                    );
                    break;
                }
                case "node_action": {
                    String nodeActionName = step.optString("node_action", step.optString("action_name", ""));
                    actionResult = a11y.performNodeAction(
                        nodeActionName, optStr(step, "path"), optStr(step, "ref"), stepSnap,
                        stepDisplayId, stepWindowId, stepPkg, stepStrict, stepAutoHeal, step
                    );
                    break;
                }
                case "click_text": {
                    actionResult = a11y.clickText(
                        step.optString("text", ""), step.optString("view_id", ""),
                        step.optLong("timeout_ms", 3000), stepDisplayId, stepWindowId, stepPkg
                    );
                    break;
                }
                case "click_any_text": {
                    actionResult = a11y.clickAnyText(
                        parseStringList(step, "texts"), step.optString("view_id", ""),
                        step.optLong("timeout_ms", 3000), stepDisplayId, stepWindowId, stepPkg
                    );
                    break;
                }
                case "if_present":
                case "dismiss_if_present": {
                    // Non-failing conditional step: if matching text/texts/view_id is visible, click it (or back)
                    List<String> texts = parseStringList(step, "texts");
                    if (texts.isEmpty() && !step.optString("text", "").isEmpty()) {
                        texts = Collections.singletonList(step.optString("text"));
                    }
                    String vid = step.optString("view_id", "");
                    long probeMs = step.optLong("timeout_ms", 250L);
                    AccessibilityControlService.ActionResult clicked = a11y.clickAnyText(
                        texts, vid, probeMs, stepDisplayId, stepWindowId, stepPkg
                    );
                    stepRes.put("present", clicked.ok);
                    stepOk = true; // Conditional step never fails batch when target is absent
                    break;
                }
                case "ui_gate_check": {
                    JSONObject gate = a11y.checkNativeUiGate(stepDisplayId);
                    stepRes.put("gate", gate);
                    boolean detected = gate.optBoolean("detected", false);
                    boolean failOnGate = step.optBoolean("fail_on_gate", true);
                    if (detected && failOnGate) {
                        stepOk = false;
                        failReason = "human_gate_detected";
                        stepRes.put("reason", "human_gate_detected");
                        stepRes.put("error", gate.optString("summary", "Human gate detected"));
                    } else {
                        stepOk = true;
                    }
                    break;
                }
                case "keyboard_hide": {
                    actionResult = a11y.keyboardControl(step.optString("mode", "pulse_hide"));
                    break;
                }
                case "scroll": {
                    actionResult = a11y.scroll(
                        step.optString("direction", "forward"),
                        optStr(step, "path"), optStr(step, "ref"), stepSnap,
                        stepDisplayId, stepWindowId, stepPkg, stepStrict, stepAutoHeal
                    );
                    break;
                }
                case "scroll_until": {
                    actionResult = a11y.scrollUntil(
                        step.optString("text", ""), step.optString("view_id", ""),
                        optStr(step, "path"), optStr(step, "ref"), stepSnap,
                        step.optString("direction", "forward"),
                        step.optInt("max_scrolls", 8), step.optLong("delay_ms", 220),
                        step.optBoolean("click", false), stepDisplayId, stepWindowId, stepPkg
                    );
                    break;
                }
                case "ime_action": {
                    actionResult = a11y.imeAction(
                        optStr(step, "path"), optStr(step, "ref"), stepSnap,
                        stepDisplayId, stepWindowId, stepPkg, stepStrict, stepAutoHeal
                    );
                    break;
                }
                case "long_press": {
                    Double x = step.has("x") ? step.getDouble("x") : null;
                    Double y = step.has("y") ? step.getDouble("y") : null;
                    actionResult = a11y.longPress(
                        optStr(step, "path"), optStr(step, "ref"), stepSnap, x, y,
                        step.optLong("duration_ms", 650), stepDisplayId, stepWindowId,
                        stepPkg, stepStrict, stepAutoHeal
                    );
                    break;
                }
                case "double_tap": {
                    Double x = step.has("x") ? step.getDouble("x") : null;
                    Double y = step.has("y") ? step.getDouble("y") : null;
                    actionResult = a11y.doubleTap(
                        optStr(step, "path"), optStr(step, "ref"), stepSnap, x, y,
                        step.optLong("interval_ms", 90), stepDisplayId, stepWindowId,
                        stepPkg, stepStrict, stepAutoHeal
                    );
                    break;
                }
                case "drag": {
                    actionResult = a11y.drag(
                        (float) step.getDouble("x1"), (float) step.getDouble("y1"),
                        (float) step.getDouble("x2"), (float) step.getDouble("y2"),
                        step.optLong("hold_ms", 350L), step.optLong("duration_ms", 500L),
                        stepDisplayId, stepPkg
                    );
                    break;
                }
                case "pinch": {
                    actionResult = a11y.pinch(
                        (float) step.getDouble("cx"), (float) step.getDouble("cy"),
                        (float) step.getDouble("start_radius"), (float) step.getDouble("end_radius"),
                        step.optLong("duration_ms", 400L), stepDisplayId, stepPkg
                    );
                    break;
                }
                case "paste": {
                    actionResult = a11y.pasteText(
                        step.has("text") ? step.optString("text", "") : null,
                        stepDisplayId, stepWindowId, stepPkg
                    );
                    break;
                }
                case "type": {
                    String t = step.optString("text", "");
                    if (t.length() > 32768) throw new IllegalArgumentException("text too long");
                    actionResult = a11y.typeTextGuarded(t, stepDisplayId, stepWindowId, stepPkg);
                    break;
                }
                case "set_text": {
                    String t = step.optString("text", "");
                    if (t.length() > 32768) throw new IllegalArgumentException("text too long");
                    actionResult = a11y.setTextTarget(
                        optStr(step, "path"), optStr(step, "ref"), stepSnap, t,
                        stepDisplayId, stepWindowId, stepPkg, stepStrict, stepAutoHeal
                    );
                    break;
                }
                case "swipe": {
                    actionResult = a11y.swipeGuarded(
                        (float) step.getDouble("x1"), (float) step.getDouble("y1"),
                        (float) step.getDouble("x2"), (float) step.getDouble("y2"),
                        Math.max(50, Math.min(5000, step.optLong("duration_ms", 350))),
                        stepDisplayId, stepPkg
                    );
                    break;
                }
                case "global_action":
                    actionResult = a11y.globalActionByName(step.optString("name", ""), stepPkg);
                    break;
                case "back":
                    actionResult = a11y.globalActionGuarded(AccessibilityService.GLOBAL_ACTION_BACK, stepPkg);
                    break;
                case "home":
                    actionResult = a11y.globalActionGuarded(AccessibilityService.GLOBAL_ACTION_HOME, stepPkg);
                    break;
                case "recents":
                    actionResult = a11y.globalActionGuarded(AccessibilityService.GLOBAL_ACTION_RECENTS, stepPkg);
                    break;
                case "sleep": {
                    long ms = Math.max(50, Math.min(5000, step.optLong("ms", 500)));
                    Thread.sleep(ms);
                    stepOk = true;
                    break;
                }
                case "ui": {
                    AccessibilityControlService.ActionResult guard = a11y.checkPackageGuard(stepPkg, stepDisplayId, stepWindowId);
                    if (guard != null) {
                        actionResult = guard;
                    } else {
                        stepRes.put("ui", a11y.getUiTree(stepDisplayId, stepWindowId));
                        stepOk = true;
                    }
                    break;
                }
                case "ui_compact": {
                    AccessibilityControlService.ActionResult guard = a11y.checkPackageGuard(stepPkg, stepDisplayId, stepWindowId);
                    if (guard != null) {
                        actionResult = guard;
                    } else {
                        JSONObject compact = a11y.getCompactUi(
                            stepDisplayId,
                            step.optBoolean("viewport_only", false),
                            step.optBoolean("visible_only", false),
                            step.optBoolean("all_windows", false),
                            stepWindowId
                        );
                        stepRes.put("ui", compact);
                        String newSnap = compact.optString("snapshotId", "");
                        if (!newSnap.isEmpty()) {
                            activeSnapshotId = newSnap;
                            stepRes.put("snapshotId", newSnap);
                        }
                        stepOk = compact.optBoolean("available", false);
                    }
                    break;
                }
                default:
                    throw new IllegalArgumentException("unknown batch action: " + action);
            }

            if (actionResult != null) {
                stepOk = actionResult.ok;
                if (actionResult.data != null) {
                    java.util.Iterator<String> keys = actionResult.data.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        stepRes.put(k, actionResult.data.get(k));
                    }
                }
                if (!actionResult.ok) {
                    if (!actionResult.reason.isEmpty()) stepRes.put("reason", actionResult.reason);
                    if (!actionResult.message.isEmpty()) stepRes.put("error", actionResult.message);
                    if (failReason.isEmpty()) failReason = actionResult.reason;
                }
            }

            stepRes.put("ok", stepOk);
            stepRes.put("elapsedMs", SystemClock.uptimeMillis() - stepStart);
            results.put(stepRes);

            if (!stepOk) {
                allOk = false;
                if (step.optBoolean("stop_on_error", true)) break;
            }
        }

        JSONObject batchOut = new JSONObject()
            .put("ok", allOk)
            .put("apiVersion", 5)
            .put("displayId", Math.max(0, batchDisplayId))
            .put("executedSteps", results.length())
            .put("totalElapsedMs", SystemClock.uptimeMillis() - batchStart)
            .put("currentGeneration", CompanionEventBus.shared().getGeneration())
            .put("results", results);
        if (activeSnapshotId != null && !activeSnapshotId.isEmpty()) {
            batchOut.put("snapshotId", activeSnapshotId);
        }
        if (!allOk && !failReason.isEmpty()) {
            batchOut.put("reason", failReason);
        }
        respondJson(output, allOk ? 200 : 409, batchOut);
    }

    private void handleExecutionTransition(OutputStream output, JSONObject args) throws Exception {
        if (!CompanionFeatureFlags.shared().isEnabled(CompanionFeatureFlags.FLAG_HITL_STATE_MACHINE)) {
            respondJson(output, 409, new JSONObject().put("ok", false).put("reason", "flag_disabled"));
            return;
        }
        String action = args.getString("action").trim().toLowerCase(Locale.ROOT);
        long nowMs = System.currentTimeMillis();
        ExecutionStateMachine sm = ExecutionStateMachine.shared();
        ExecutionStateMachine.RunContext ctx;
        try {
            switch (action) {
                case "start":
                    ctx = sm.startRun(
                        args.getString("run_id"),
                        args.optString("flow_name", "default"),
                        args.optString("target_url", ""),
                        args.optInt("step_index", 0),
                        args.optString("step_action", "init"),
                        nowMs
                    );
                    CompanionRuntimeService.clearUserActionNotification(appContext);
                    break;
                case "step":
                    ctx = sm.advanceStep(
                        args.getInt("step_index"),
                        args.optString("step_action", ""),
                        args.optString("target_url", ""),
                        nowMs
                    );
                    break;
                case "pause_user": {
                    String gateRaw = args.optString("gate_kind", "HUMAN_VERIFICATION").trim().toUpperCase(Locale.ROOT);
                    HumanGateDetector.GateKind gateKind;
                    try { gateKind = HumanGateDetector.GateKind.valueOf(gateRaw); }
                    catch (IllegalArgumentException ignored) { gateKind = HumanGateDetector.GateKind.HUMAN_VERIFICATION; }
                    String targetUrl = args.optString("target_url", "");
                    String reason = args.optString("reason", "Acción manual requerida");
                    ctx = sm.pauseForUser(reason, gateKind, targetUrl, nowMs);
                    CompanionRuntimeService.notifyUserActionRequired(appContext, ctx.runId, reason, ctx.targetUrl);
                    if (args.optBoolean("focus_browser", false) && WebSessionManager.isWebUrl(ctx.targetUrl)) {
                        openBrowser(ctx.targetUrl);
                    }
                    break;
                }
                case "resume":
                    ctx = sm.beginResume(nowMs);
                    CompanionRuntimeService.clearUserActionNotification(appContext);
                    break;
                case "running":
                    ctx = sm.markRunningAfterResume(nowMs);
                    break;
                case "complete":
                    ctx = sm.complete(nowMs);
                    CompanionRuntimeService.clearUserActionNotification(appContext);
                    break;
                case "fail":
                    ctx = sm.fail(args.optString("error_code", "error"), args.optString("error_message", ""), nowMs);
                    CompanionRuntimeService.clearUserActionNotification(appContext);
                    break;
                case "reset":
                    ctx = sm.resetToIdle(nowMs);
                    CompanionRuntimeService.clearUserActionNotification(appContext);
                    break;
                default:
                    respondJson(output, 400, new JSONObject().put("ok", false).put("error", "unknown transition action: " + action));
                    return;
            }
        } catch (IllegalStateException badState) {
            respondJson(output, 409, new JSONObject().put("ok", false).put("reason", "invalid_transition").put("error", badState.getMessage()));
            return;
        }
        respondJson(output, 200, buildExecutionStateJson(15).put("context", contextToJson(ctx)));
    }

    // --- Context-level helpers (work even if AccessibilityControlService is unbound) ---

    private JSONArray listDisplays(AccessibilityControlService a11yOpt) throws Exception {
        return onMain(() -> {
            JSONArray out = new JSONArray();
            DisplayManager dm = (DisplayManager) appContext.getSystemService(Context.DISPLAY_SERVICE);
            if (dm == null) return out;
            for (Display d : dm.getDisplays()) {
                if (d == null) continue;
                int did = d.getDisplayId();
                android.graphics.Point size = new android.graphics.Point();
                d.getRealSize(size);
                JSONObject item = new JSONObject();
                item.put("displayId", did);
                item.put("name", d.getName() == null ? ("Display #" + did) : d.getName());
                item.put("widthPx", size.x);
                item.put("heightPx", size.y);
                item.put("state", d.getState());
                item.put("rotation", d.getRotation());
                item.put("isDefault", did == Display.DEFAULT_DISPLAY);
                if (a11yOpt != null) {
                    try {
                        item.put("activePackage", a11yOpt.getActivePackageOnDisplay(did));
                    } catch (Exception ignored) {
                        item.put("activePackage", "");
                    }
                } else {
                    item.put("activePackage", "");
                }
                out.put(item);
            }
            return out;
        });
    }

    private JSONArray listPackages() throws Exception {
        return onMain(() -> {
            JSONArray packages = new JSONArray();
            android.content.pm.PackageManager pm = appContext.getPackageManager();
            List<android.content.pm.ApplicationInfo> apps = pm.getInstalledApplications(0);
            Collections.sort(apps, (a, b) -> a.packageName.compareTo(b.packageName));
            for (android.content.pm.ApplicationInfo app : apps) {
                if (pm.getLaunchIntentForPackage(app.packageName) != null) {
                    packages.put(app.packageName);
                }
            }
            return packages;
        });
    }

    private JSONObject getDeviceInfo() throws Exception {
        return onMain(() -> {
            JSONObject info = new JSONObject();
            info.put("model", Build.MODEL);
            info.put("manufacturer", Build.MANUFACTURER);
            info.put("sdkInt", Build.VERSION.SDK_INT);
            info.put("release", Build.VERSION.RELEASE);

            android.util.DisplayMetrics dm = appContext.getResources().getDisplayMetrics();
            info.put("widthPx", dm.widthPixels);
            info.put("heightPx", dm.heightPixels);
            info.put("densityDpi", dm.densityDpi);

            Intent battery = appContext.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (battery != null) {
                int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                int plugged = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                info.put("batteryPercent", scale > 0 ? (level * 100) / scale : level);
                info.put("plugged", plugged != 0);
                info.put("pluggedType", plugged);
            }

            try {
                info.put("screenOffTimeoutMs", Settings.System.getInt(appContext.getContentResolver(), Settings.System.SCREEN_OFF_TIMEOUT));
            } catch (Exception ignored) {}
            try {
                info.put("stayOnWhilePluggedIn", Settings.Global.getInt(appContext.getContentResolver(), Settings.Global.STAY_ON_WHILE_PLUGGED_IN));
            } catch (Exception ignored) {}
            info.put("screenInteractive", isScreenInteractive());
            info.put("deviceLocked", isDeviceLocked());
            info.put("ignoringBatteryOptimizations", isIgnoringBatteryOptimizations());
            info.put("runtimeServiceRunning", CompanionRuntimeService.isRunning());
            info.put("accessibilityConnected", AccessibilityControlService.isConnected());
            info.put("notificationListenerConnected", CompanionNotificationListener.isConnected());
            info.put("serverHostedBy", CompanionBridgeHost.hostOwnerLabel());
            info.put("versionName", BuildConfig.VERSION_NAME);
            return info;
        });
    }

    private boolean isScreenInteractive() {
        try {
            PowerManager pm = (PowerManager) appContext.getSystemService(Context.POWER_SERVICE);
            return pm == null || pm.isInteractive();
        } catch (Exception ignored) {
            return true;
        }
    }

    private boolean isDeviceLocked() {
        try {
            KeyguardManager km = (KeyguardManager) appContext.getSystemService(Context.KEYGUARD_SERVICE);
            return km != null && km.isKeyguardLocked();
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isIgnoringBatteryOptimizations() {
        try {
            PowerManager pm = (PowerManager) appContext.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(appContext.getPackageName());
        } catch (Exception ignored) {
            return false;
        }
    }

    /**
     * POST /v1/wake (#1112): turns the screen on even when it is off/locked. Acquires a timed screen
     * wake lock and, if the screen is still off (activity=auto) or on request (activity=always),
     * launches the transient WakeActivity (showWhenLocked + turnScreenOn). Never dismisses the keyguard.
     */
    private JSONObject wakeScreen(JSONObject args) throws Exception {
        long holdMs = ScreenWakeController.clampHoldMs(args.optLong("duration_ms", ScreenWakeController.DEFAULT_HOLD_MS));
        String activityMode = ScreenWakeController.normalizeActivityMode(args.opt("activity"));
        boolean interactiveBefore = isScreenInteractive();
        boolean lockedBefore = isDeviceLocked();

        boolean wakeLockAcquired = false;
        String wakeLockError = "";
        try {
            ScreenWakeController.acquireScreenWakeLock(appContext, holdMs);
            wakeLockAcquired = true;
        } catch (RuntimeException error) {
            wakeLockError = error.getClass().getSimpleName() + ": " + error.getMessage();
            android.util.Log.w("AutamedicaCompanion", "wake lock acquire failed", error);
        }
        boolean interactive = waitForScreenInteractive(interactiveBefore ? 0L : 700L);

        boolean activityRequested = "always".equals(activityMode) || ("auto".equals(activityMode) && !interactive);
        boolean activityLaunched = false;
        String activityError = "";
        if (activityRequested) {
            try {
                activityLaunched = onMain(() -> {
                    activityLaunchContext().startActivity(ScreenWakeController.buildWakeActivityIntent(appContext, holdMs));
                    return true;
                });
            } catch (Exception error) {
                activityError = error.getClass().getSimpleName() + ": " + error.getMessage();
                android.util.Log.w("AutamedicaCompanion", "wake activity launch failed", error);
            }
            interactive = waitForScreenInteractive(2000L);
        }

        JSONObject out = new JSONObject()
            .put("ok", interactive)
            .put("screenInteractiveBefore", interactiveBefore)
            .put("screenInteractive", interactive)
            .put("deviceLockedBefore", lockedBefore)
            .put("deviceLocked", isDeviceLocked())
            .put("holdMs", holdMs)
            .put("wakeLockAcquired", wakeLockAcquired)
            .put("activityMode", activityMode)
            .put("activityLaunched", activityLaunched);
        if (!wakeLockError.isEmpty()) out.put("wakeLockError", wakeLockError);
        if (!activityError.isEmpty()) out.put("activityError", activityError);
        if (!interactive) {
            out.put("reason", "screen_still_off");
            out.put("hint", "Verificá 'Mostrar en pantalla de bloqueo' y 'Ventanas emergentes en segundo plano' (MIUI) para Autamedica Companion.");
        }
        return out;
    }

    private boolean waitForScreenInteractive(long timeoutMs) throws InterruptedException {
        long deadline = SystemClock.uptimeMillis() + Math.max(0L, timeoutMs);
        while (true) {
            if (isScreenInteractive()) return true;
            if (SystemClock.uptimeMillis() >= deadline) return false;
            Thread.sleep(100L);
        }
    }

    private Context activityLaunchContext() {
        AccessibilityControlService a11y = AccessibilityControlService.getInstance();
        return a11y != null ? a11y : appContext;
    }

    private boolean openApp(String packageName, int displayId) throws Exception {
        return onMain(() -> {
            Context launchCtx = activityLaunchContext();
            Intent intent = appContext.getPackageManager().getLaunchIntentForPackage(packageName);
            if (intent == null) return false;
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (displayId > 0 && Build.VERSION.SDK_INT >= 26) {
                ActivityOptions opts = ActivityOptions.makeBasic();
                opts.setLaunchDisplayId(displayId);
                launchCtx.startActivity(intent, opts.toBundle());
            } else {
                launchCtx.startActivity(intent);
            }
            return true;
        });
    }

    private boolean openUrl(String value) throws Exception {
        return onMain(() -> {
            Uri uri = Uri.parse(value);
            String scheme = uri.getScheme();
            if (!"https".equals(scheme) && !"http".equals(scheme) && !"whatsapp".equals(scheme)) return false;
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activityLaunchContext().startActivity(intent);
            return true;
        });
    }

    private boolean openBrowser(String url) throws Exception {
        boolean requested = onMain(() -> {
            Intent intent = new Intent(appContext, BrowserActivity.class);
            intent.putExtra("url", url);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            activityLaunchContext().startActivity(intent);
            return true;
        });
        if (!requested) return false;
        long deadline = SystemClock.uptimeMillis() + 2500;
        while (SystemClock.uptimeMillis() < deadline) {
            if (BrowserActivity.isReady()) return true;
            Thread.sleep(100);
        }
        return BrowserActivity.isReady();
    }

    private boolean openAccessibilitySettings() {
        try {
            return onMain(() -> {
                Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activityLaunchContext().startActivity(intent);
                return true;
            });
        } catch (Exception ignored) {
            return false;
        }
    }

    private String getClipboardFallback() throws Exception {
        return onMain(() -> {
            ClipboardManager cm = (ClipboardManager) appContext.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null || !cm.hasPrimaryClip()) return "";
            ClipData clip = cm.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(appContext);
            return text == null ? "" : text.toString();
        });
    }

    private boolean setClipboardFallback(String text) throws Exception {
        return onMain(() -> {
            ClipboardManager cm = (ClipboardManager) appContext.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) return false;
            cm.setPrimaryClip(ClipData.newPlainText("autamedica", text == null ? "" : text));
            return true;
        });
    }

    private JSONObject getRecentEvents(long sinceSeq, int limit, Set<String> types, String packageFilter) throws Exception {
        CompanionEventBus bus = CompanionEventBus.shared();
        List<CompanionEventBus.Event> events = bus.recent(sinceSeq, limit, types, packageFilter);
        JSONArray arr = new JSONArray();
        for (CompanionEventBus.Event ev : events) {
            arr.put(serializeEvent(ev));
        }
        return new JSONObject()
            .put("ok", true)
            .put("latestSeq", bus.getLatestSeq())
            .put("generation", bus.getGeneration())
            .put("currentPackage", bus.getCurrentPackage())
            .put("events", arr);
    }

    private JSONObject waitForEvent(long sinceSeq, Set<String> types, String packageFilter, String textContains, long timeoutMs) throws Exception {
        CompanionEventBus bus = CompanionEventBus.shared();
        long start = SystemClock.uptimeMillis();
        CompanionEventBus.Event ev = bus.awaitEvent(sinceSeq, types, packageFilter, textContains, timeoutMs);
        JSONObject out = new JSONObject()
            .put("ok", ev != null)
            .put("matched", ev != null)
            .put("latestSeq", bus.getLatestSeq())
            .put("generation", bus.getGeneration())
            .put("currentPackage", bus.getCurrentPackage())
            .put("elapsedMs", SystemClock.uptimeMillis() - start);
        if (ev != null) out.put("event", serializeEvent(ev));
        else out.put("reason", "timeout");
        return out;
    }

    private static JSONObject serializeEvent(CompanionEventBus.Event ev) throws Exception {
        return new JSONObject()
            .put("seq", ev.seq)
            .put("generation", ev.generation)
            .put("timestampMs", ev.timestampMs)
            .put("type", ev.type)
            .put("package", ev.packageName)
            .put("detail", ev.detail);
    }

    private JSONObject buildExecutionStateJson(int logLimit) throws Exception {
        ExecutionStateMachine sm = ExecutionStateMachine.shared();
        ExecutionStateMachine.RunContext ctx = sm.getContext();
        JSONArray logs = new JSONArray();
        for (ExecutionStateMachine.LogEntry entry : sm.recentLogs(logLimit)) {
            logs.put(new JSONObject(entry.toJsonString()));
        }
        return new JSONObject()
            .put("ok", true)
            .put("context", contextToJson(ctx))
            .put("recentLogs", logs);
    }

    private static JSONObject contextToJson(ExecutionStateMachine.RunContext ctx) throws Exception {
        return new JSONObject(ctx.toJsonString());
    }

    private void respondAction(OutputStream output, AccessibilityControlService.ActionResult result) throws Exception {
        JSONObject json = result.toJson(CompanionEventBus.shared().getGeneration());
        respondJson(output, result.ok ? 200 : 409, json);
    }

    private void respondNative(OutputStream output, NativeCapabilitiesManager.CapabilityResponse response) throws Exception {
        respondJson(output, response.httpStatus, response.payload);
    }

    private void respondJson(OutputStream output, int status, JSONObject json) throws Exception {
        respond(output, status, "application/json; charset=utf-8", json.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static boolean isTruthy(String v) {
        return "1".equals(v) || "true".equalsIgnoreCase(v);
    }

    private static String optStr(JSONObject obj, String key) {
        if (!obj.has(key) || obj.isNull(key)) return null;
        String val = obj.optString(key, "");
        return val.isEmpty() ? null : val;
    }

    private static List<String> parseStringList(JSONObject obj, String key) {
        List<String> out = new ArrayList<>();
        if (!obj.has(key) || obj.isNull(key)) return out;
        Object raw = obj.opt(key);
        if (raw instanceof JSONArray) {
            JSONArray arr = (JSONArray) raw;
            for (int i = 0; i < arr.length(); i++) {
                String s = arr.optString(i, "").trim();
                if (!s.isEmpty()) out.add(s);
            }
        } else if (raw instanceof String) {
            String s = ((String) raw).trim();
            if (!s.isEmpty()) out.add(s);
        }
        return out;
    }

    private static Set<String> parseTypeSet(JSONObject args) {
        Set<String> types = new HashSet<>();
        if (args.has("types")) {
            Object raw = args.opt("types");
            if (raw instanceof JSONArray) {
                JSONArray arr = (JSONArray) raw;
                for (int i = 0; i < arr.length(); i++) {
                    String s = arr.optString(i, "").trim();
                    if (!s.isEmpty()) types.add(s);
                }
            } else if (raw instanceof String) {
                types.addAll(CompanionEventBus.parseTypes((String) raw));
            }
        }
        return types;
    }

    private static long parseLong(String value, long fallback) {
        if (value == null || value.isEmpty()) return fallback;
        try { return Long.parseLong(value); }
        catch (NumberFormatException ignored) { return fallback; }
    }

    private static void respond(OutputStream output, int status, String type, byte[] body) throws Exception {
        respondWithHeaders(output, status, type, "", body);
    }

    private static void respondWithHeaders(OutputStream output, int status, String type, String extraHeaders, byte[] body) throws Exception {
        BridgeHttpFraming.writeResponse(
            output,
            status,
            type,
            extraHeaders,
            body,
            Boolean.TRUE.equals(CURRENT_KEEP_ALIVE.get())
        );
    }

    private static byte[] jsonError(String message) {
        return BridgeHttpFraming.jsonErrorBytes(message);
    }
}
