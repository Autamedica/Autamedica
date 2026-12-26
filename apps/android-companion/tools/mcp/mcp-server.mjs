#!/usr/bin/env node
import readline from "node:readline";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright-core";

const execFileAsync = promisify(execFile);
const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));

function resolveRuntimeScript(envVar, fileName) {
  const candidates = [
    process.env[envVar],
    path.resolve(THIS_DIR, "../runtime", fileName),
    path.join("/root/Autamedica-src/apps/android/e2e", fileName)
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[candidates.length - 1];
}

const VDISPLAY_SCRIPT = resolveRuntimeScript("AUTAMEDICA_VDISPLAY_SCRIPT", "virtual_display.py");
const FLOWSTORE_SCRIPT = resolveRuntimeScript("AUTAMEDICA_FLOWSTORE_SCRIPT", "smart_agent.py");
const RUNTIME_SCRIPT = resolveRuntimeScript("AUTAMEDICA_RUNTIME_SCRIPT", "companion_runtime.py");

const DEFAULT_CANDIDATE_BASES = [
  process.env.AUTAMEDICA_ANDROID_URL,
  "http://127.0.0.1:18765",
  "http://127.0.0.1:18775"
].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);
const EXPLICIT_CDP = process.env.AUTAMEDICA_CDP_URL || "";
const TOKEN = process.env.AUTAMEDICA_ANDROID_TOKEN || "";
const PROTOCOL = "2024-11-05";

let activeBase = DEFAULT_CANDIDATE_BASES[0] || "http://127.0.0.1:18765";

function pairedCdpUrl(baseUrl) {
  if (EXPLICIT_CDP && baseUrl === process.env.AUTAMEDICA_ANDROID_URL) return EXPLICIT_CDP;
  try {
    const u = new URL(baseUrl);
    const port = Number(u.port || 18765);
    u.port = String(port + 1);
    return u.toString().replace(/\/$/, "");
  } catch {
    return EXPLICIT_CDP || "http://127.0.0.1:18766";
  }
}

if (!TOKEN || TOKEN.length < 64) {
  process.stderr.write("AUTAMEDICA_ANDROID_TOKEN (256-bit token) is required.\n");
  process.exit(2);
}

let browser = null;
let connecting = null;
let activePage = null;
const networkEvents = [];
const attachedPages = new WeakSet();

const tools = [
  { name: "android_status", description: "Estado de Autamedica Companion v0.9.0, FGS, accesibilidad, HITL y puertos locales.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_displays", description: "Lista todas las pantallas Android (física 0 y pantallas virtuales secundarias) con resolución y app activa en cada una.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_windows", description: "Lista todas las ventanas interactivas en un display (apps, dialogs, ModalBottomSheet, menus, teclado IME con bounds y foco).", inputSchema: { type: "object", properties: { display_id: { type: "integer", minimum: 0 } }, additionalProperties: false } },
  { name: "android_get_ui_tree", description: "Lee el árbol de accesibilidad Android profundo con metadatos Compose/Material3; soporta display_id y window_id.", inputSchema: { type: "object", properties: { display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 } }, additionalProperties: false } },
  { name: "android_get_ui_compact", description: "Devuelve snapshot transaccional (snapshotId, generation, package, windowId) con metadatos completos (actions, customActions, heading, error, range, collection); soporta display_id, window_id, viewport_only, visible_only y all_windows.", inputSchema: { type: "object", properties: { display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, viewport_only: { type: "boolean" }, visible_only: { type: "boolean" }, all_windows: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_a11y_audit", description: "Ejecuta auditoría automática de accesibilidad WCAG/Material/TalkBack sobre la pantalla actual (etiquetas faltantes, touch targets <48dp, campos editables sin hint, recortes, headings).", inputSchema: { type: "object", properties: { display_id: { type: "integer", minimum: 0 }, all_windows: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_ui_gate_check", description: "Detector pasivo de solo lectura sobre la UI nativa Android: clasifica login/password, 2FA/OTP, biometría, diálogos de permisos, CAPTCHA/verificación humana o confirmación de pago sin interactuar.", inputSchema: { type: "object", properties: { display_id: { type: "integer", minimum: 0 } }, additionalProperties: false } },
  { name: "android_recover_accessibility", description: "Abre Ajustes de Accesibilidad y/o publica notificación accionable para reactivar AccessibilityControlService cuando el bridge está en modo degradado.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_shizuku_status", description: "Devuelve el estado persistente de Shizuku (instalado, binder vivo, permiso, UserService UID 2000/0, último fallo).", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_shizuku_reconnect", description: "Fuerza reintento inmediato y espera a que el UserService de Shizuku quede enlazado (solo loopback 127.0.0.1).", inputSchema: { type: "object", properties: { timeout_ms: { type: "integer", minimum: 500, maximum: 15000 } }, additionalProperties: false } },
  { name: "android_shizuku_exec", description: "Ejecuta un comando shell en el UserService persistente de Shizuku (UID 2000/0, estrictamente solo loopback 127.0.0.1).", inputSchema: { type: "object", properties: { command: { type: "string" }, timeout_ms: { type: "integer", minimum: 200, maximum: 20000 }, max_output_bytes: { type: "integer", minimum: 1024, maximum: 262144 } }, required: ["command"], additionalProperties: false } },

  // --- 12 Native Capabilities (Termux:API equivalents, #1322) ---
  { name: "native_battery", description: "Lee nivel, carga, fuente, temperatura y salud de la batería de forma nativa.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "native_wakelock", description: "Consulta estado, adquiere (con duración acotada y auto-liberación) o libera wake-lock nativo.", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["status", "acquire", "release"] }, duration_ms: { type: "integer", minimum: 1000, maximum: 600000 }, level: { type: "string", enum: ["partial", "screen"] }, tag: { type: "string" } }, required: ["action"], additionalProperties: false } },
  { name: "native_wifi", description: "Lee estado Wi-Fi nativo (conexión, SSID/BSSID con permiso, IP, velocidad de enlace y señal).", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "native_notification", description: "Publica, lista o cancela notificaciones propias de Companion por id (no lee otras apps).", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["post", "cancel", "list"] }, id: { type: "string" }, title: { type: "string" }, content: { type: "string" }, priority: { type: "string", enum: ["low", "default", "high"] }, ongoing: { type: "boolean" }, all: { type: "boolean" } }, required: ["action"], additionalProperties: false } },
  { name: "native_dialog", description: "Muestra diálogo nativo en pantalla (confirm sí/no, text libre o select) con timeout y cancelación distinguibles.", inputSchema: { type: "object", properties: { type: { type: "string", enum: ["confirm", "text", "select"] }, title: { type: "string" }, message: { type: "string" }, options: { type: "array", items: { type: "string" } }, multi_select: { type: "boolean" }, hint: { type: "string" }, initial_text: { type: "string" }, timeout_ms: { type: "integer", minimum: 1000, maximum: 120000 } }, required: ["type"], additionalProperties: false } },
  { name: "native_camera_capture", description: "Captura foto nativa trasera/frontal sin abrir la app de cámara del sistema y devuelve referencia/archivo.", inputSchema: { type: "object", properties: { facing: { type: "string", enum: ["back", "front"] }, camera_id: { type: "string" }, quality: { type: "integer", minimum: 10, maximum: 100 }, max_width: { type: "integer", minimum: 0, maximum: 4096 }, timeout_ms: { type: "integer", minimum: 2000, maximum: 30000 }, include_base64: { type: "boolean" }, require_approval: { type: "boolean" } }, additionalProperties: false } },
  { name: "native_location", description: "Obtiene ubicación actual con precisión y timeout, devolviendo coordenadas, precisión y antigüedad sin registrar en logs.", inputSchema: { type: "object", properties: { accuracy: { type: "string", enum: ["high", "balanced", "coarse"] }, timeout_ms: { type: "integer", minimum: 1000, maximum: 60000 }, max_age_ms: { type: "integer", minimum: 0 }, fallback_last_known: { type: "boolean" }, require_approval: { type: "boolean" } }, additionalProperties: false } },
  { name: "native_job_scheduler", description: "Programa, lista o cancela trabajos diferidos/periódicos persistentes en Android JobScheduler.", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["schedule", "list", "cancel"] }, job_id: { type: "string" }, mode: { type: "string", enum: ["once", "periodic"] }, delay_ms: { type: "integer", minimum: 0 }, interval_ms: { type: "integer", minimum: 900000 }, action_type: { type: "string", enum: ["record", "notify", "ensure_bridge", "toast", "vibrate"] }, payload: { type: "object" }, network: { type: "string", enum: ["none", "any", "unmetered", "cellular"] }, requires_charging: { type: "boolean" }, requires_battery_not_low: { type: "boolean" }, requires_device_idle: { type: "boolean" }, all: { type: "boolean" }, limit: { type: "integer", minimum: 1, maximum: 200 } }, required: ["action"], additionalProperties: false } },
  { name: "native_toast", description: "Muestra un toast nativo con texto y duración corta o larga.", inputSchema: { type: "object", properties: { text: { type: "string" }, duration: { type: "string", enum: ["short", "long"] } }, required: ["text"], additionalProperties: false } },
  { name: "native_vibrate", description: "Vibra el dispositivo con duración o patrón acotados (o cancela vibración activa).", inputSchema: { type: "object", properties: { duration_ms: { type: "integer", minimum: 10, maximum: 10000 }, pattern_ms: { type: "array", items: { type: "integer", minimum: 0, maximum: 5000 } }, amplitude: { type: "integer", minimum: -1, maximum: 255 }, cancel: { type: "boolean" } }, additionalProperties: false } },
  { name: "native_approval", description: "Solicita aprobación biométrica (huella) o confirmación explícita en pantalla devolviendo approved/rejected/cancelled.", inputSchema: { type: "object", properties: { title: { type: "string" }, subtitle: { type: "string" }, description: { type: "string" }, method: { type: "string", enum: ["auto", "biometric", "screen"] }, require_biometric_only: { type: "boolean" }, timeout_ms: { type: "integer", minimum: 2000, maximum: 120000 } }, additionalProperties: false } },
  { name: "native_permissions", description: "Consulta estado de permisos runtime por capacidad o solicita permisos faltantes explícitamente.", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["status", "request"] }, capability: { type: "string", enum: ["camera", "location", "wifi", "notification"] }, timeout_ms: { type: "integer", minimum: 1000, maximum: 120000 } }, additionalProperties: false } },
  { name: "native_audit", description: "Consulta la auditoría de invocaciones de capacidades nativas (capacidad, resultado y duración, sin datos sensibles).", inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 200 }, capability: { type: "string" } }, additionalProperties: false } },

  { name: "android_set_text", description: "Inyecta texto directo en un nodo Android por path o ref+snapshot_id sin abrir teclado (~15 ms), con display_id, window_id y auto_heal opcionales.", inputSchema: { type: "object", properties: { path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, strict_generation: { type: "boolean" }, auto_heal: { type: "boolean" }, text: { type: "string" } }, required: ["text"], additionalProperties: false } },
  { name: "android_screenshot", description: "Captura rápida de pantalla o ventana Android (WebP escalado 0.5x por defecto; soporta display_id, window_id API 34+, format, scale, quality, fresh).", inputSchema: { type: "object", properties: { display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, format: { type: "string", enum: ["webp", "jpeg", "png"] }, scale: { type: "number", minimum: 0.25, maximum: 1 }, quality: { type: "integer", minimum: 30, maximum: 100 }, fresh: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_open_app", description: "Abre una aplicación Android por package name (soporta display_id opcional para lanzar en pantalla virtual sin ADB).", inputSchema: { type: "object", properties: { package: { type: "string" }, display_id: { type: "integer", minimum: 0 } }, required: ["package"], additionalProperties: false } },
  { name: "android_tap", description: "Toca una coordenada de pantalla Android (con display_id y expected_package opcionales).", inputSchema: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, display_id: { type: "integer", minimum: 0 }, expected_package: { type: "string" } }, required: ["x", "y"], additionalProperties: false } },
  { name: "android_click_element", description: "Pulsa un nodo Android por path o ref+snapshot_id con display_id, window_id, expected_package y auto_heal.", inputSchema: { type: "object", properties: { path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, strict_generation: { type: "boolean" }, auto_heal: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_node_action", description: "Ejecuta cualquier acción nativa AccessibilityNodeInfo (show_on_screen, scroll_to_position, set_progress, expand, collapse, dismiss, page_up, page_down, page_left, page_right, select, clear_selection, set_selection, copy, cut, custom_action) sin coordenadas.", inputSchema: { type: "object", properties: { node_action: { type: "string" }, path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, strict_generation: { type: "boolean" }, auto_heal: { type: "boolean" }, row: { type: "integer" }, column: { type: "integer" }, value: { type: "number" }, start: { type: "integer" }, end: { type: "integer" }, action_id: { type: "integer" }, label: { type: "string" } }, required: ["node_action"], additionalProperties: false } },
  { name: "android_click_text", description: "Busca y pulsa un elemento Android por texto, descripción o view_id con espera reactiva, display_id/window_id y guardia expected_package.", inputSchema: { type: "object", properties: { text: { type: "string" }, view_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, timeout_ms: { type: "integer", minimum: 0, maximum: 15000 } }, additionalProperties: false } },
  { name: "android_click_any_text", description: "Busca y pulsa la primera coincidencia entre múltiples variantes de texto (ej. ['Pesquisar','Buscar','Search']) en una sola espera reactiva.", inputSchema: { type: "object", properties: { texts: { type: "array", items: { type: "string" } }, view_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, timeout_ms: { type: "integer", minimum: 0, maximum: 15000 } }, required: ["texts"], additionalProperties: false } },
  { name: "android_scroll", description: "Hace scroll semántico (forward/backward/down/up/left/right) en un contenedor específico por path/ref o en el contenedor principal.", inputSchema: { type: "object", properties: { direction: { type: "string", enum: ["forward", "backward", "down", "up", "left", "right"] }, path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, auto_heal: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_scroll_until", description: "Hace scroll nativo en bucle dentro del dispositivo hasta encontrar text o view_id en una sola llamada HTTP (con click atómico opcional).", inputSchema: { type: "object", properties: { text: { type: "string" }, view_id: { type: "string" }, path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, direction: { type: "string", enum: ["forward", "backward", "down", "up", "left", "right"] }, max_scrolls: { type: "integer", minimum: 1, maximum: 25 }, delay_ms: { type: "integer", minimum: 50, maximum: 2000 }, click: { type: "boolean" }, expected_package: { type: "string" } }, additionalProperties: false } },
  { name: "android_ime_action", description: "Ejecuta ACTION_IME_ENTER (Enviar/Buscar/Listo) sobre el campo enfocado o un nodo por path/ref sin abrir teclado.", inputSchema: { type: "object", properties: { path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, strict_generation: { type: "boolean" }, auto_heal: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_keyboard_hide", description: "Controla el teclado virtual vía SoftKeyboardController (pulse_hide oculta y restaura auto de forma segura; también soporta auto, hidden, status).", inputSchema: { type: "object", properties: { mode: { type: "string", enum: ["pulse_hide", "auto", "hidden", "status"] } }, additionalProperties: false } },
  { name: "android_long_press", description: "Ejecuta pulsación prolongada (ACTION_LONG_CLICK o gesto) sobre path/ref o coordenadas (x, y).", inputSchema: { type: "object", properties: { path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, x: { type: "number" }, y: { type: "number" }, duration_ms: { type: "integer", minimum: 400, maximum: 3000 }, expected_package: { type: "string" }, auto_heal: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_double_tap", description: "Ejecuta doble toque sobre path/ref o coordenadas (x, y).", inputSchema: { type: "object", properties: { path: { type: "string" }, ref: { type: "string" }, snapshot_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, x: { type: "number" }, y: { type: "number" }, interval_ms: { type: "integer", minimum: 40, maximum: 250 }, expected_package: { type: "string" }, auto_heal: { type: "boolean" } }, additionalProperties: false } },
  { name: "android_drag", description: "Ejecuta gesto de arrastre (hold + desplazamiento continuo) de (x1,y1) a (x2,y2), con display_id opcional.", inputSchema: { type: "object", properties: { x1: { type: "number" }, y1: { type: "number" }, x2: { type: "number" }, y2: { type: "number" }, hold_ms: { type: "integer", minimum: 0, maximum: 2000 }, duration_ms: { type: "integer", minimum: 80, maximum: 4000 }, display_id: { type: "integer", minimum: 0 }, expected_package: { type: "string" } }, required: ["x1", "y1", "x2", "y2"], additionalProperties: false } },
  { name: "android_pinch", description: "Ejecuta gesto multitouch de 2 dedos (pinch-to-zoom) centrado en (cx, cy) desde start_radius hasta end_radius.", inputSchema: { type: "object", properties: { cx: { type: "number" }, cy: { type: "number" }, start_radius: { type: "number" }, end_radius: { type: "number" }, duration_ms: { type: "integer", minimum: 120, maximum: 3000 }, display_id: { type: "integer", minimum: 0 }, expected_package: { type: "string" } }, required: ["cx", "cy", "start_radius", "end_radius"], additionalProperties: false } },
  { name: "android_assert_package", description: "Verifica que la app en primer plano coincida con package (esperando reactivamente si timeout_ms > 0).", inputSchema: { type: "object", properties: { package: { type: "string" }, display_id: { type: "integer", minimum: 0 }, timeout_ms: { type: "integer", minimum: 0, maximum: 15000 } }, required: ["package"], additionalProperties: false } },
  { name: "android_assert_text", description: "Comprueba instantáneamente si text o view_id existe (o no existe con exists=false) en la UI actual.", inputSchema: { type: "object", properties: { text: { type: "string" }, view_id: { type: "string" }, exists: { type: "boolean" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" } }, additionalProperties: false } },
  { name: "android_wait_for_text", description: "Espera texto o view_id visible en Android usando el Event Bus reactivo (sin polling) y guardia opcional expected_package.", inputSchema: { type: "object", properties: { text: { type: "string" }, view_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, timeout_ms: { type: "integer", minimum: 200, maximum: 20000 } }, additionalProperties: false } },
  { name: "android_wait_gone", description: "Espera reactivamente hasta que un texto/spinner/diálogo desaparezca de la pantalla.", inputSchema: { type: "object", properties: { text: { type: "string" }, view_id: { type: "string" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, expected_package: { type: "string" }, timeout_ms: { type: "integer", minimum: 200, maximum: 20000 } }, additionalProperties: false } },
  { name: "android_wait_idle", description: "Espera reactivamente hasta que la UI se estabilice durante quiet_ms sin cambios de generación (reemplaza sleeps fijos).", inputSchema: { type: "object", properties: { quiet_ms: { type: "integer", minimum: 40, maximum: 5000 }, timeout_ms: { type: "integer", minimum: 100, maximum: 20000 } }, additionalProperties: false } },
  { name: "android_events_recent", description: "Lee eventos recientes del Event Bus reactivo (window_state_changed, window_content_changed, windows_changed, announcement, view_focused, text_changed, view_scrolled, toast, notification_posted, hitl_*).", inputSchema: { type: "object", properties: { since_seq: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 250 }, types: { type: "string" }, package: { type: "string" } }, additionalProperties: false } },
  { name: "android_events_wait", description: "Espera reactivamente (sin polling) a que ocurra un evento de accesibilidad, notificación o HITL en el Event Bus.", inputSchema: { type: "object", properties: { since_seq: { type: "integer", minimum: 0 }, types: { type: "array", items: { type: "string" } }, package: { type: "string" }, text: { type: "string" }, timeout_ms: { type: "integer", minimum: 100, maximum: 30000 } }, additionalProperties: false } },
  { name: "android_get_clipboard", description: "Lee el texto actual del portapapeles de Android.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_set_clipboard", description: "Copia un texto al portapapeles de Android.", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false } },
  { name: "android_paste", description: "Pega texto en el campo Android enfocado usando el portapapeles.", inputSchema: { type: "object", properties: { text: { type: "string" }, display_id: { type: "integer", minimum: 0 }, expected_package: { type: "string" } }, additionalProperties: false } },
  { name: "android_recent_notifications", description: "Devuelve las notificaciones recientes capturadas por NotificationListenerService (incluyendo bigText, textLines y actions).", inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 80 } }, additionalProperties: false } },
  { name: "android_active_notifications", description: "Devuelve las notificaciones actualmente activas en la barra de estado Android con sus claves y acciones disponibles.", inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 80 } }, additionalProperties: false } },
  { name: "android_notification_action", description: "Abre una notificación (action_index=-1) o invoca una acción segura / respuesta RemoteInput por key sin desplegar la barra.", inputSchema: { type: "object", properties: { key: { type: "string" }, action_index: { type: "integer", minimum: -1 }, reply_text: { type: "string" } }, required: ["key"], additionalProperties: false } },
  { name: "android_notification_dismiss", description: "Descarta una notificación activa por su key sin tocar la pantalla.", inputSchema: { type: "object", properties: { key: { type: "string" } }, required: ["key"], additionalProperties: false } },
  { name: "android_type", description: "Escribe en el campo Android que tenga el foco.", inputSchema: { type: "object", properties: { text: { type: "string" }, display_id: { type: "integer", minimum: 0 }, expected_package: { type: "string" } }, required: ["text"], additionalProperties: false } },
  { name: "android_swipe", description: "Ejecuta un gesto swipe Android (soporta display_id y expected_package).", inputSchema: { type: "object", properties: { x1: { type: "number" }, y1: { type: "number" }, x2: { type: "number" }, y2: { type: "number" }, duration_ms: { type: "integer", minimum: 50, maximum: 5000 }, display_id: { type: "integer", minimum: 0 }, expected_package: { type: "string" } }, required: ["x1", "y1", "x2", "y2"], additionalProperties: false } },
  { name: "android_global_action", description: "Ejecuta una acción global del sistema: back, home, recents, notifications, dismiss_notification_shade, quick_settings, toggle_split_screen.", inputSchema: { type: "object", properties: { name: { type: "string", enum: ["back", "home", "recents", "notifications", "dismiss_notification_shade", "quick_settings", "toggle_split_screen"] }, expected_package: { type: "string" } }, required: ["name"], additionalProperties: false } },
  { name: "android_back", description: "Ejecuta Atrás en Android (con guardia opcional expected_package para evitar cerrar otra app o Termux).", inputSchema: { type: "object", properties: { expected_package: { type: "string" } }, additionalProperties: false } },
  { name: "android_home", description: "Vuelve al inicio de Android (con guardia opcional expected_package).", inputSchema: { type: "object", properties: { expected_package: { type: "string" } }, additionalProperties: false } },
  { name: "android_recents", description: "Abre apps recientes en Android.", inputSchema: { type: "object", properties: { expected_package: { type: "string" } }, additionalProperties: false } },
  { name: "android_notifications", description: "Despliega la barra de notificaciones en Android.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_runtime", description: "Inicia o detiene el Foreground Service de Autamedica Companion (hospeda el servidor HTTP/CDP y mantiene PARTIAL_WAKE_LOCK).", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["start", "stop"] } }, required: ["action"], additionalProperties: false } },
  { name: "android_list_packages", description: "Lista las aplicaciones instaladas y lanzables en Android.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_device_info", description: "Devuelve batería, carga, screen_off_timeout, stay_on_while_plugged_in, estado de servicios y resolución/DPI de pantalla.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "android_batch", description: "Batch v5: ejecuta hasta 60 acciones Android en 1 llamada HTTP (open, assert_package, assert_text, wait_for_text, wait_gone, wait_idle, click, click_text, click_any_text, if_present, dismiss_if_present, ui_gate_check, node_action, keyboard_hide, set_text, scroll, scroll_until, ime_action, long_press, double_tap, drag, pinch, paste, type, tap, swipe, global_action, back, home, recents, sleep, ui, ui_compact) con display_id, window_id, expected_package, snapshot_id y auto_heal.", inputSchema: { type: "object", properties: { steps: { type: "array", items: { type: "object" } }, expected_package: { type: "string" }, snapshot_id: { type: "string" }, strict_generation: { type: "boolean" }, display_id: { type: "integer", minimum: 0 }, window_id: { type: "integer", minimum: 1 }, auto_heal: { type: "boolean" } }, required: ["steps"], additionalProperties: false } },
  { name: "android_open_url", description: "Abre un enlace web o esquema de aplicación en Android.", inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"], additionalProperties: false } },

  // --- HITL State Machine, Session v2 & Feature Flags (v0.8.0+) ---
  { name: "android_execution_state", description: "Lee el estado persistente HITL (IDLE/RUNNING/AWAITING_USER/RESUMING/COMPLETED/FAILED) y los logs recientes en SQLite del APK.", inputSchema: { type: "object", properties: { logs: { type: "integer", minimum: 1, maximum: 200 } }, additionalProperties: false } },
  { name: "android_execution_transition", description: "Ejecuta una transición HITL en el APK (start, step, pause_user, resume, running, complete, fail, reset).", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["start", "step", "pause_user", "resume", "running", "complete", "fail", "reset"] }, run_id: { type: "string" }, flow_name: { type: "string" }, target_url: { type: "string" }, step_index: { type: "integer", minimum: 0 }, step_action: { type: "string" }, gate_kind: { type: "string" }, reason: { type: "string" }, focus_browser: { type: "boolean" }, error_code: { type: "string" }, error_message: { type: "string" } }, required: ["action"], additionalProperties: false } },
  { name: "companion_flags_get", description: "Lee los feature flags configurables en tiempo real del APK Companion.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "companion_flags_set", description: "Actualiza feature flags en tiempo real en el APK Companion sin recompilar.", inputSchema: { type: "object", properties: { flags: { type: "object" } }, required: ["flags"], additionalProperties: false } },

  // --- WebView / Playwright CDP ---
  { name: "browser_status", description: "Comprueba conexión CDP, motor Chromium/WebView, pestañas, URL y título.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_navigate", description: "Abre el navegador Companion y navega a cualquier sitio HTTP/HTTPS con Internet.", inputSchema: { type: "object", properties: { url: { type: "string" }, wait_until: { type: "string", enum: ["load", "domcontentloaded", "networkidle", "commit"] } }, required: ["url"], additionalProperties: false } },
  { name: "browser_state", description: "Devuelve estado rápido del WebView (ready, url, title, progress, canGoBack, canGoForward) vía Tier-1 HTTP sin requerir Playwright.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_gate_check", description: "Ejecuta detector pasivo HumanGateDetector sobre el WebView activo (login, 2FA/OTP, verificación humana) sin interactuar.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_session_status", description: "Devuelve el estado persistente WebSessionManager v2 (última URL, origen, timestamp de flush; sin exponer cookies).", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_session_flush", description: "Fuerza CookieManager.flush() y guarda metadatos cifrados de sesión del WebView.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_wait", description: "Espera en el dispositivo a que cargue el documento o aparezca un selector CSS o texto en el WebView (Tier-1 HTTP).", inputSchema: { type: "object", properties: { selector: { type: "string" }, text: { type: "string" }, timeout_ms: { type: "integer", minimum: 200, maximum: 20000 } }, additionalProperties: false } },
  { name: "browser_back", description: "Navega hacia atrás en el historial del WebView Companion.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_forward", description: "Navega hacia adelante en el historial del WebView Companion.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_snapshot", description: "Extrae en una sola llamada los controles DOM interactivos visibles (ref, selector, label, value, checked) del WebView.", inputSchema: { type: "object", properties: { include_hidden: { type: "boolean" } }, additionalProperties: false } },
  { name: "web_fetch_clean", description: "Tier 0 sin navegador: descarga una URL por HTTP y devuelve texto semántico/JSON y enlaces en milisegundos.", inputSchema: { type: "object", properties: { url: { type: "string" }, max_chars: { type: "integer", minimum: 500, maximum: 50000 } }, required: ["url"], additionalProperties: false } },
  { name: "browser_click", description: "Playwright locator(selector).click() con auto-wait y comprobación de visibilidad (fallback Tier-1 HTTP).", inputSchema: { type: "object", properties: { selector: { type: "string" }, timeout_ms: { type: "integer", minimum: 500, maximum: 60000 } }, required: ["selector"], additionalProperties: false } },
  { name: "browser_fill", description: "Playwright locator(selector).fill(value), con eventos input/change (fallback Tier-1 HTTP).", inputSchema: { type: "object", properties: { selector: { type: "string" }, value: { type: "string" }, timeout_ms: { type: "integer", minimum: 500, maximum: 60000 } }, required: ["selector", "value"], additionalProperties: false } },
  { name: "browser_get_text", description: "Obtiene el texto renderizado de la página o de un selector CSS.", inputSchema: { type: "object", properties: { selector: { type: "string" } }, additionalProperties: false } },
  { name: "browser_get_url", description: "Devuelve la URL y el título de la pestaña activa.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_evaluate", description: "Ejecuta JavaScript en el contexto de la página mediante Playwright o Tier-1 HTTP.", inputSchema: { type: "object", properties: { script: { type: "string" } }, required: ["script"], additionalProperties: false } },
  { name: "browser_screenshot", description: "Captura la página Chromium (viewport o página completa) con Playwright.", inputSchema: { type: "object", properties: { full_page: { type: "boolean" } }, additionalProperties: false } },
  { name: "browser_wait_for_selector", description: "Espera que un selector CSS alcance el estado visible, attached o hidden.", inputSchema: { type: "object", properties: { selector: { type: "string" }, state: { type: "string", enum: ["attached", "detached", "visible", "hidden"] }, timeout_ms: { type: "integer", minimum: 500, maximum: 60000 } }, required: ["selector"], additionalProperties: false } },
  { name: "browser_list_tabs", description: "Lista las páginas/tabs Chromium visibles para la sesión CDP.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_network_log", description: "Devuelve eventos de solicitudes, respuestas y fallos HTTP observados desde el inicio de la captura.", inputSchema: { type: "object", properties: { clear: { type: "boolean" }, limit: { type: "integer", minimum: 1, maximum: 200 } }, additionalProperties: false } },
  { name: "browser_reload", description: "Recarga la página actual mediante Playwright o Tier-1 HTTP.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "browser_cdp_send", description: "Envía cualquier método CDP directamente al target Chromium activo.", inputSchema: { type: "object", properties: { method: { type: "string" }, params: { type: "object" } }, required: ["method"], additionalProperties: false } },
  { name: "browser_session_state", description: "Informa dominios y nombres de cookies persistidas, claves de localStorage y URL restaurable. Nunca devuelve valores de cookies.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },

  // --- Encrypted Vault ---
  { name: "vault_list_keys", description: "Lista nombres de claves guardadas en la bóveda cifrada Android Keystore.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "vault_store_secret", description: "Guarda una clave o secreto en la bóveda AES-256-GCM protegida por Android Keystore.", inputSchema: { type: "object", properties: { name: { type: "string" }, value: { type: "string" } }, required: ["name", "value"], additionalProperties: false } },
  { name: "vault_read_secret", description: "Lee un secreto de la bóveda Android cifrada cuando la tarea lo necesita.", inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false } },
  { name: "vault_delete_secret", description: "Elimina un secreto de la bóveda cifrada; el token de conexión está protegido.", inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false } },

  // --- Virtual Display (Wireless ADB) ---
  { name: "vdisplay_adb_pair", description: "Empareja Depuración Inalámbrica local del teléfono una sola vez (host:puerto + código de 6 dígitos).", inputSchema: { type: "object", properties: { host_port: { type: "string" }, code: { type: "string" } }, required: ["host_port", "code"], additionalProperties: false } },
  { name: "vdisplay_adb_connect", description: "Conecta ADB inalámbrico local (ej. 127.0.0.1:41234) para controlar la segunda pantalla virtual.", inputSchema: { type: "object", properties: { host_port: { type: "string" } }, required: ["host_port"], additionalProperties: false } },
  { name: "vdisplay_status", description: "Devuelve estado de conexión ADB local, pantallas activas y display virtual secundario.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "vdisplay_create", description: "Crea una segunda pantalla virtual aislada vía ADB (overlay_display_devices).", inputSchema: { type: "object", properties: { width: { type: "integer", minimum: 360, maximum: 2160 }, height: { type: "integer", minimum: 640, maximum: 3840 }, density: { type: "integer", minimum: 120, maximum: 640 }, secure: { type: "boolean" }, own_content_only: { type: "boolean" } }, additionalProperties: false } },
  { name: "vdisplay_destroy", description: "Elimina la segunda pantalla virtual y restaura el teléfono a una sola pantalla.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "vdisplay_launch_app", description: "Lanza una aplicación Android directamente dentro de la segunda pantalla virtual (am start --display <id>).", inputSchema: { type: "object", properties: { package: { type: "string" }, display_id: { type: "integer", minimum: 1 } }, required: ["package"], additionalProperties: false } },
  { name: "vdisplay_tap", description: "Envía un toque aislado únicamente a la segunda pantalla virtual.", inputSchema: { type: "object", properties: { x: { type: "integer" }, y: { type: "integer" }, display_id: { type: "integer", minimum: 1 } }, required: ["x", "y"], additionalProperties: false } },
  { name: "vdisplay_swipe", description: "Envía un gesto swipe aislado a la segunda pantalla virtual.", inputSchema: { type: "object", properties: { x1: { type: "integer" }, y1: { type: "integer" }, x2: { type: "integer" }, y2: { type: "integer" }, duration_ms: { type: "integer", minimum: 50, maximum: 5000 }, display_id: { type: "integer", minimum: 1 } }, required: ["x1", "y1", "x2", "y2"], additionalProperties: false } },
  { name: "vdisplay_text", description: "Escribe texto en el campo enfocado de la segunda pantalla virtual.", inputSchema: { type: "object", properties: { text: { type: "string" }, display_id: { type: "integer", minimum: 1 } }, required: ["text"], additionalProperties: false } },
  { name: "vdisplay_keyevent", description: "Envía una tecla (ej. KEYCODE_BACK, KEYCODE_ENTER) aislada a la segunda pantalla virtual.", inputSchema: { type: "object", properties: { keycode: { type: "string" }, display_id: { type: "integer", minimum: 1 } }, required: ["keycode"], additionalProperties: false } },
  { name: "vdisplay_screenshot", description: "Captura PNG de la segunda pantalla virtual vía ADB o Accessibility takeScreenshot.", inputSchema: { type: "object", properties: { display_id: { type: "integer", minimum: 1 } }, additionalProperties: false } },

  // --- Codified Flows (FlowStore) & Durable SQLite Job Queue (companion_runtime.py) ---
  { name: "flow_list", description: "Lista los flujos codificados guardados en FlowStore (recetas determinísticas con self-healing y métricas).", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "flow_get", description: "Devuelve la definición JSON completa de un flujo guardado en FlowStore.", inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false } },
  { name: "flow_save", description: "Guarda o actualiza una receta de flujo en FlowStore.", inputSchema: { type: "object", properties: { name: { type: "string" }, target: { type: "string" }, tier: { type: "integer", enum: [1, 2] }, description: { type: "string" }, defaults: { type: "object" }, read_only: { type: "boolean" }, steps: { type: "array", items: { type: "object" } } }, required: ["name", "target", "steps"], additionalProperties: false } },
  { name: "flow_replay", description: "Ejecuta de forma determinística un flujo guardado de FlowStore con overrides de variables y self-healing semántico.", inputSchema: { type: "object", properties: { name: { type: "string" }, overrides: { type: "object" }, return_to_termux: { type: "boolean" } }, required: ["name"], additionalProperties: false } },

  { name: "job_enqueue", description: "Encola un job multi-paso durable en SQLite (soporta conectores API, WebView y Android nativo con checkpoints HITL).", inputSchema: { type: "object", properties: { flow_name: { type: "string" }, steps: { type: "array", items: { type: "object" } }, job_id: { type: "string" } }, required: ["flow_name", "steps"], additionalProperties: false } },
  { name: "job_status", description: "Consulta el estado, checkpoint y timeline de eventos de un job durable (o lista los últimos jobs).", inputSchema: { type: "object", properties: { job_id: { type: "string" } }, additionalProperties: false } },
  { name: "job_run", description: "Ejecuta o reanuda un job durable desde su checkpoint persistido en SQLite (pausa automáticamente ante gates HITL).", inputSchema: { type: "object", properties: { job_id: { type: "string" }, no_wait: { type: "boolean" } }, required: ["job_id"], additionalProperties: false } },
  { name: "job_pause", description: "Pausa manualmente un job en estado AWAITING_USER conservando su checkpoint.", inputSchema: { type: "object", properties: { job_id: { type: "string" }, reason: { type: "string" } }, required: ["job_id"], additionalProperties: false } },
  { name: "job_resume", description: "Reanuda un job pausado en SQLite desde su step_index guardado sin repetir pasos completados.", inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"], additionalProperties: false } }
];

async function request(reqPath, options = {}, timeoutMs = 25000) {
  const candidates = [activeBase, ...DEFAULT_CANDIDATE_BASES.filter(b => b !== activeBase)];
  let lastNetworkError = null;
  for (const base of candidates) {
    try {
      const response = await fetch(base + reqPath, {
        ...options,
        headers: { Authorization: "Bearer " + TOKEN, ...(options.headers || {}) },
        signal: AbortSignal.timeout(Math.max(5000, Number(timeoutMs) || 25000))
      });
      activeBase = base;
      if (!response.ok) {
        const message = await response.text();
        throw new Error("Android Companion HTTP " + response.status + ": " + message.slice(0, 500));
      }
      return response;
    } catch (err) {
      if (String(err?.message || "").startsWith("Android Companion HTTP ")) throw err;
      lastNetworkError = err;
    }
  }
  throw lastNetworkError || new Error("Android Companion no responde en puertos " + candidates.join(", "));
}

async function post(reqPath, args, timeoutMs = 25000) {
  const response = await request(reqPath, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args)
  }, timeoutMs);
  return response.json();
}

function redactUrl(value) {
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
      if (/token|auth|code|secret|password|signature|session|key/i.test(key))
        url.searchParams.set(key, "[REDACTED]");
    }
    return url.toString();
  } catch { return String(value).slice(0, 2000); }
}

function recordNetwork(event) {
  networkEvents.push({ at: new Date().toISOString(), ...event });
  if (networkEvents.length > 200) networkEvents.splice(0, networkEvents.length - 200);
}

function attachNetwork(page) {
  if (attachedPages.has(page)) return;
  attachedPages.add(page);
  page.on("request", req => {
    recordNetwork({ event: "request", method: req.method(), url: redactUrl(req.url()), resourceType: req.resourceType() });
  });
  page.on("response", resp => {
    recordNetwork({ event: "response", method: resp.request().method(), url: redactUrl(resp.url()), status: resp.status(), ok: resp.ok() });
  });
  page.on("requestfailed", req => {
    recordNetwork({ event: "requestfailed", method: req.method(), url: redactUrl(req.url()), error: req.failure()?.errorText || "request failed" });
  });
}

async function ensureBrowser(timeoutMs = 20000) {
  if (browser?.isConnected()) return browser;
  if (connecting) return connecting;
  connecting = (async () => {
    const deadline = Date.now() + timeoutMs;
    let lastError;
    while (Date.now() < deadline) {
      try {
        const cdpEndpoint = pairedCdpUrl(activeBase);
        browser = await chromium.connectOverCDP(cdpEndpoint, {
          headers: { Authorization: "Bearer " + TOKEN },
          timeout: Math.min(10000, Math.max(1500, deadline - Date.now()))
        });
        browser.on("disconnected", () => {
          browser = null;
          connecting = null;
          activePage = null;
        });
        return browser;
      } catch (error) {
        lastError = error;
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }
    throw new Error("CDP no disponible en " + pairedCdpUrl(activeBase) + ". Abrí Autamedica Companion e iniciá el servicio FGS. Último error: " + String(lastError?.message || lastError));
  })();
  try { return await connecting; }
  finally { connecting = null; }
}

async function ensurePage() {
  const b = await ensureBrowser();
  const contexts = b.contexts();
  if (!contexts.length) throw new Error("Chromium CDP respondió pero todavía no publicó un BrowserContext.");
  const pages = contexts[0].pages();
  if (!pages.length) throw new Error("Chromium está conectado, pero no hay pestañas abiertas. Usá browser_navigate.");
  if (!activePage || activePage.isClosed() || !pages.includes(activePage)) activePage = pages[0];
  attachNetwork(activePage);
  activePage.setDefaultTimeout(15000);
  return activePage;
}

function requireHttpUrl(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Solo se permiten URLs HTTP y HTTPS.");
  return url.toString();
}

function auditCompactInline(compact, densityDpi = 420) {
  const elements = Array.isArray(compact?.elements) ? compact.elements : [];
  const rootBounds = Array.isArray(compact?.bounds) && compact.bounds.length === 4 ? compact.bounds : null;
  const scale = Math.max(0.75, Number(densityDpi || 420) / 160);
  const minTouchPx = Math.max(1, Math.floor(47 * scale));
  const findings = [];
  let hasHeading = false;
  let interactiveCount = 0;

  const hasLabeledChild = (bounds, selfRef) => {
    const [l, t, r, b] = bounds;
    return elements.some(other => {
      if (other.ref === selfRef) return false;
      const lbl = String(other.text || other.description || other.stateDescription || "").trim();
      if (!lbl || !Array.isArray(other.bounds) || other.bounds.length !== 4) return false;
      const [ol, ot, or_, ob] = other.bounds;
      return ol >= l - 4 && ot >= t - 4 && or_ <= r + 4 && ob <= b + 4;
    });
  };

  for (const el of elements) {
    if (el.visible === false) continue;
    const ref = String(el.ref || "");
    const cls = String(el.class || "");
    const bounds = Array.isArray(el.bounds) && el.bounds.length === 4 ? el.bounds : null;
    const text = String(el.text || "").trim();
    const desc = String(el.description || "").trim();
    const hint = String(el.hint || "").trim();
    const stateDesc = String(el.stateDescription || "").trim();
    const err = String(el.error || "").trim();

    if (el.heading || el.paneTitle) hasHeading = true;
    if (err) {
      findings.push({ severity: "info", rule: "validation_error_visible", ref, class: cls, message: `Error de validación visible: ${err}`, bounds });
    }
    if (el.editable && !(hint || desc || text)) {
      findings.push({ severity: "medium", rule: "editable_missing_label", ref, class: cls, message: "Campo editable sin hint, contentDescription ni texto visible", bounds });
    }
    if ((el.clickable || el.checkable) && el.enabled !== false) {
      interactiveCount++;
      const hasLabel = Boolean(text || desc || stateDesc || hint) || (bounds ? hasLabeledChild(bounds, ref) : false);
      if (!hasLabel) {
        findings.push({ severity: "high", rule: "missing_accessible_label", ref, class: cls, viewId: el.viewId || "", message: "Control interactivo sin texto ni contentDescription (inaccesible para TalkBack)", bounds });
      }
      if (bounds) {
        const w = bounds[2] - bounds[0];
        const h = bounds[3] - bounds[1];
        if (w > 0 && h > 0 && (w < minTouchPx || h < minTouchPx)) {
          findings.push({ severity: "medium", rule: "small_touch_target", ref, class: cls, label: (text || desc || hint).slice(0, 60), sizeDp: [Number((w / scale).toFixed(1)), Number((h / scale).toFixed(1))], message: `Área táctil menor a 48x48dp`, bounds });
        }
        if (rootBounds && w > 0 && h > 0 && (bounds[0] < rootBounds[0] - 4 || bounds[1] < rootBounds[1] - 4 || bounds[2] > rootBounds[2] + 4 || bounds[3] > rootBounds[3] + 4)) {
          findings.push({ severity: "medium", rule: "clipped_offscreen", ref, class: cls, label: (text || desc || hint).slice(0, 60), message: "Control interactivo parcialmente recortado fuera del viewport", bounds });
        }
      }
    }
  }
  if (elements.length >= 5 && !hasHeading) {
    findings.push({ severity: "low", rule: "missing_screen_heading", ref: "", class: "", message: "Pantalla sin nodo heading=true ni paneTitle para navegación TalkBack" });
  }
  const summary = { high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) if (summary[f.severity] !== undefined) summary[f.severity]++;
  const score = Math.max(0, 100 - summary.high * 15 - summary.medium * 7 - summary.low * 3);
  return { ok: true, package: compact?.package || "", displayId: Number(compact?.displayId || 0), elementCount: elements.length, interactiveCount, densityDpi, minTouchPx, score, summary, findings: findings.slice(0, 80) };
}

async function runPython(scriptPath, cliArgs, timeout = 30000) {
  const { stdout, stderr } = await execFileAsync("python3", ["-u", scriptPath, ...cliArgs], { timeout });
  return (stdout || stderr || "{}").trim();
}

async function callTool(name, args) {
  switch (name) {
    case "android_status":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/health")).json()) }];
    case "android_displays":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/displays")).json()) }];
    case "android_windows": {
      const qs = args.display_id ? `?display_id=${Number(args.display_id)}` : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/windows" + qs)).json()) }];
    }
    case "android_get_ui_tree": {
      const params = new URLSearchParams();
      if (args.display_id) params.set("display_id", String(Number(args.display_id)));
      if (args.window_id) params.set("window_id", String(Number(args.window_id)));
      const qs = params.toString() ? "?" + params.toString() : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/ui" + qs)).json()) }];
    }
    case "android_get_ui_compact": {
      const params = new URLSearchParams();
      if (args.display_id) params.set("display_id", String(Number(args.display_id)));
      if (args.window_id) params.set("window_id", String(Number(args.window_id)));
      if (args.viewport_only) params.set("viewport_only", "1");
      if (args.visible_only) params.set("visible_only", "1");
      if (args.all_windows) params.set("all_windows", "1");
      const qs = params.toString() ? "?" + params.toString() : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/ui/compact" + qs)).json()) }];
    }
    case "android_a11y_audit": {
      const params = new URLSearchParams({ visible_only: "1" });
      if (args.display_id) params.set("display_id", String(Number(args.display_id)));
      if (args.all_windows) params.set("all_windows", "1");
      const compact = await (await request("/v1/ui/compact?" + params.toString())).json();
      let dpi = 420;
      try {
        const dev = await (await request("/v1/device")).json();
        dpi = Number(dev.densityDpi || 420);
      } catch {
        dpi = 420;
      }
      return [{ type: "text", text: JSON.stringify(auditCompactInline(compact, dpi)) }];
    }
    case "android_ui_gate_check": {
      const qs = args.display_id ? `?display_id=${Number(args.display_id)}` : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/ui/gate_check" + qs)).json()) }];
    }
    case "android_recover_accessibility":
      return [{ type: "text", text: JSON.stringify(await post("/v1/recovery/accessibility_settings", {})) }];
    case "android_shizuku_status":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/shizuku/status")).json()) }];
    case "android_shizuku_reconnect":
      return [{ type: "text", text: JSON.stringify(await post("/v1/shizuku/reconnect", args)) }];
    case "android_shizuku_exec":
      return [{ type: "text", text: JSON.stringify(await post("/v1/shizuku/exec", args)) }];
    case "native_battery":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/native/battery")).json()) }];
    case "native_wakelock": {
      if (args.action === "acquire") {
        return [{ type: "text", text: JSON.stringify(await post("/v1/native/wakelock/acquire", args)) }];
      }
      if (args.action === "release") {
        return [{ type: "text", text: JSON.stringify(await post("/v1/native/wakelock/release", {})) }];
      }
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/native/wakelock")).json()) }];
    }
    case "native_wifi":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/native/wifi")).json()) }];
    case "native_notification": {
      if (args.action === "post") {
        return [{ type: "text", text: JSON.stringify(await post("/v1/native/notifications/post", args)) }];
      }
      if (args.action === "cancel") {
        return [{ type: "text", text: JSON.stringify(await post("/v1/native/notifications/cancel", args)) }];
      }
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/native/notifications")).json()) }];
    }
    case "native_dialog": {
      const waitMs = Math.max(25000, Number(args.timeout_ms || 30000) + 10000);
      return [{ type: "text", text: JSON.stringify(await post("/v1/native/dialog", args, waitMs)) }];
    }
    case "native_camera_capture": {
      const waitMs = Math.max(25000, Number(args.timeout_ms || 15000) + 15000);
      return [{ type: "text", text: JSON.stringify(await post("/v1/native/camera/capture", args, waitMs)) }];
    }
    case "native_location": {
      const waitMs = Math.max(25000, Number(args.timeout_ms || 15000) + 15000);
      return [{ type: "text", text: JSON.stringify(await post("/v1/native/location", args, waitMs)) }];
    }
    case "native_job_scheduler": {
      if (args.action === "schedule") {
        return [{ type: "text", text: JSON.stringify(await post("/v1/native/jobs/schedule", args)) }];
      }
      if (args.action === "cancel") {
        return [{ type: "text", text: JSON.stringify(await post("/v1/native/jobs/cancel", args)) }];
      }
      const qs = args.limit ? `?limit=${Number(args.limit)}` : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/native/jobs" + qs)).json()) }];
    }
    case "native_toast":
      return [{ type: "text", text: JSON.stringify(await post("/v1/native/toast", args)) }];
    case "native_vibrate":
      return [{ type: "text", text: JSON.stringify(await post("/v1/native/vibrate", args)) }];
    case "native_approval": {
      const waitMs = Math.max(25000, Number(args.timeout_ms || 30000) + 10000);
      return [{ type: "text", text: JSON.stringify(await post("/v1/native/approval", args, waitMs)) }];
    }
    case "native_permissions": {
      if (args.action === "request") {
        const waitMs = Math.max(25000, Number(args.timeout_ms || 30000) + 10000);
        return [{ type: "text", text: JSON.stringify(await post("/v1/native/permissions/request", args, waitMs)) }];
      }
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/native/permissions")).json()) }];
    }
    case "native_audit": {
      const qs = new URLSearchParams();
      if (args.limit !== undefined) qs.set("limit", String(args.limit));
      if (args.capability) qs.set("capability", String(args.capability));
      const suffix = qs.toString() ? "?" + qs.toString() : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/native/audit" + suffix)).json()) }];
    }
    case "android_set_text":
      return [{ type: "text", text: JSON.stringify(await post("/v1/set_text", args)) }];
    case "android_screenshot": {
      const params = new URLSearchParams();
      if (args.display_id) params.set("display_id", String(Number(args.display_id)));
      if (args.window_id) params.set("window_id", String(Number(args.window_id)));
      params.set("format", String(args.format || "webp"));
      params.set("scale", String(args.scale !== undefined ? Number(args.scale) : 0.5));
      params.set("quality", String(args.quality !== undefined ? Number(args.quality) : 75));
      if (args.fresh) params.set("fresh", "1");
      const response = await request("/v1/screenshot?" + params.toString());
      const ctype = (response.headers.get("content-type") || "image/png").split(";")[0].trim();
      return [{ type: "image", data: Buffer.from(await response.arrayBuffer()).toString("base64"), mimeType: ctype }];
    }
    case "android_open_app":
      return [{ type: "text", text: JSON.stringify(await post("/v1/open", args)) }];
    case "android_tap":
      return [{ type: "text", text: JSON.stringify(await post("/v1/tap", args)) }];
    case "android_click_element":
      return [{ type: "text", text: JSON.stringify(await post("/v1/click", args)) }];
    case "android_node_action":
      return [{ type: "text", text: JSON.stringify(await post("/v1/node_action", args)) }];
    case "android_click_text":
      return [{ type: "text", text: JSON.stringify(await post("/v1/click_text", args)) }];
    case "android_click_any_text":
      return [{ type: "text", text: JSON.stringify(await post("/v1/click_any_text", args)) }];
    case "android_scroll":
      return [{ type: "text", text: JSON.stringify(await post("/v1/scroll", args)) }];
    case "android_scroll_until":
      return [{ type: "text", text: JSON.stringify(await post("/v1/scroll_until", args)) }];
    case "android_ime_action":
      return [{ type: "text", text: JSON.stringify(await post("/v1/ime_action", args)) }];
    case "android_keyboard_hide":
      return [{ type: "text", text: JSON.stringify(await post("/v1/keyboard/hide", args)) }];
    case "android_long_press":
      return [{ type: "text", text: JSON.stringify(await post("/v1/long_press", args)) }];
    case "android_double_tap":
      return [{ type: "text", text: JSON.stringify(await post("/v1/double_tap", args)) }];
    case "android_drag":
      return [{ type: "text", text: JSON.stringify(await post("/v1/drag", args)) }];
    case "android_pinch":
      return [{ type: "text", text: JSON.stringify(await post("/v1/pinch", args)) }];
    case "android_assert_package":
      return [{ type: "text", text: JSON.stringify(await post("/v1/assert_package", args)) }];
    case "android_assert_text":
      return [{ type: "text", text: JSON.stringify(await post("/v1/assert_text", args)) }];
    case "android_wait_for_text":
      return [{ type: "text", text: JSON.stringify(await post("/v1/wait_for_text", args)) }];
    case "android_wait_gone":
      return [{ type: "text", text: JSON.stringify(await post("/v1/wait_gone", args)) }];
    case "android_wait_idle":
      return [{ type: "text", text: JSON.stringify(await post("/v1/wait_idle", args)) }];
    case "android_events_recent": {
      const qs = new URLSearchParams();
      if (args.since_seq !== undefined) qs.set("since_seq", String(args.since_seq));
      if (args.limit !== undefined) qs.set("limit", String(args.limit));
      if (args.types) qs.set("types", String(args.types));
      if (args.package) qs.set("package", String(args.package));
      const suffix = qs.toString() ? "?" + qs.toString() : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/events/recent" + suffix)).json()) }];
    }
    case "android_events_wait":
      return [{ type: "text", text: JSON.stringify(await post("/v1/events/wait", args)) }];
    case "android_get_clipboard":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/clipboard")).json()) }];
    case "android_set_clipboard":
      return [{ type: "text", text: JSON.stringify(await post("/v1/clipboard", args)) }];
    case "android_paste":
      return [{ type: "text", text: JSON.stringify(await post("/v1/paste", args)) }];
    case "android_recent_notifications": {
      const qs = args.limit ? `?limit=${Number(args.limit)}` : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/notifications/recent" + qs)).json()) }];
    }
    case "android_active_notifications": {
      const qs = args.limit ? `?limit=${Number(args.limit)}` : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/notifications/active" + qs)).json()) }];
    }
    case "android_notification_action":
      return [{ type: "text", text: JSON.stringify(await post("/v1/notifications/action", args)) }];
    case "android_notification_dismiss":
      return [{ type: "text", text: JSON.stringify(await post("/v1/notifications/dismiss", args)) }];
    case "android_type":
      return [{ type: "text", text: JSON.stringify(await post("/v1/type", args)) }];
    case "android_swipe":
      return [{ type: "text", text: JSON.stringify(await post("/v1/swipe", args)) }];
    case "android_global_action":
      return [{ type: "text", text: JSON.stringify(await post("/v1/global_action", args)) }];
    case "android_back":
      return [{ type: "text", text: JSON.stringify(await post("/v1/back", args)) }];
    case "android_home":
      return [{ type: "text", text: JSON.stringify(await post("/v1/home", args)) }];
    case "android_recents":
      return [{ type: "text", text: JSON.stringify(await post("/v1/recents", args)) }];
    case "android_notifications":
      return [{ type: "text", text: JSON.stringify(await post("/v1/notifications", {})) }];
    case "android_runtime": {
      const endpoint = args.action === "stop" ? "/v1/runtime/stop" : "/v1/runtime/start";
      return [{ type: "text", text: JSON.stringify(await post(endpoint, {})) }];
    }
    case "android_list_packages":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/packages")).json()) }];
    case "android_device_info":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/device")).json()) }];
    case "android_batch":
      return [{ type: "text", text: JSON.stringify(await post("/v1/batch", args)) }];
    case "android_open_url":
      return [{ type: "text", text: JSON.stringify(await post("/v1/url", args)) }];

    // --- HITL / Feature Flags ---
    case "android_execution_state": {
      const qs = args.logs ? `?logs=${Number(args.logs)}` : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/execution/state" + qs)).json()) }];
    }
    case "android_execution_transition":
      return [{ type: "text", text: JSON.stringify(await post("/v1/execution/transition", args)) }];
    case "companion_flags_get":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/config/flags")).json()) }];
    case "companion_flags_set":
      return [{ type: "text", text: JSON.stringify(await post("/v1/config/flags", args)) }];

    // --- WebView / Playwright ---
    case "browser_state":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/browser/state")).json()) }];
    case "browser_gate_check":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/browser/gate_check")).json()) }];
    case "browser_session_status":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/session/status")).json()) }];
    case "browser_session_flush":
      return [{ type: "text", text: JSON.stringify(await post("/v1/session/flush", {})) }];
    case "browser_wait":
      return [{ type: "text", text: JSON.stringify(await post("/v1/browser/wait", args)) }];
    case "browser_back":
      return [{ type: "text", text: JSON.stringify(await post("/v1/browser/back", {})) }];
    case "browser_forward":
      return [{ type: "text", text: JSON.stringify(await post("/v1/browser/forward", {})) }];
    case "browser_snapshot": {
      const qs = args.include_hidden ? "?all=1" : "";
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/browser/snapshot" + qs)).json()) }];
    }
    case "web_fetch_clean": {
      const targetUrl = requireHttpUrl(args.url);
      const maxChars = Math.max(500, Math.min(50000, Number(args.max_chars || 16000)));
      const resp = await fetch(targetUrl, { signal: AbortSignal.timeout(12000), headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile" } });
      const ctype = resp.headers.get("content-type") || "";
      const raw = await resp.text();
      if (ctype.includes("application/json")) return [{ type: "text", text: raw.slice(0, maxChars) }];
      const clean = raw
        .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, "\n")
        .replace(/<\/?(p|div|li|tr|h[1-6]|br|section|article)[^>]*>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      return [{ type: "text", text: JSON.stringify({ url: resp.url, status: resp.status, text: clean.slice(0, maxChars) }) }];
    }
    case "browser_navigate": {
      const url = requireHttpUrl(args.url);
      const waitUntil = ["load", "domcontentloaded", "networkidle", "commit"].includes(args.wait_until) ? args.wait_until : "domcontentloaded";
      if (!browser?.isConnected()) await post("/v1/browser/navigate", { url });
      try {
        const page = await ensurePage();
        await page.goto(url, { waitUntil, timeout: 60000 });
        return [{ type: "text", text: JSON.stringify({ url: page.url(), title: await page.title(), browser: "Chromium WebView via CDP" }) }];
      } catch {
        const state = await post("/v1/browser/wait", { timeout_ms: 10000 }).catch(() => ({ ok: true, url }));
        return [{ type: "text", text: JSON.stringify({ ...state, browser: "Chromium WebView via Tier-1 HTTP fallback" }) }];
      }
    }
    case "browser_status": {
      const b = await ensureBrowser(5000);
      const pages = b.contexts().flatMap(context => context.pages());
      return [{ type: "text", text: JSON.stringify({
        connected: b.isConnected(),
        engine: "Chromium WebView",
        protocol: "Chrome DevTools Protocol",
        pages: await Promise.all(pages.map(async page => ({ url: redactUrl(page.url()), title: await page.title(), active: page === activePage })))
      }) }];
    }
    case "browser_click": {
      try {
        const page = await ensurePage();
        await page.locator(args.selector).click({ timeout: Number(args.timeout_ms || 15000) });
        return [{ type: "text", text: JSON.stringify({ clicked: args.selector, url: page.url() }) }];
      } catch (cdpErr) {
        const fallback = await post("/v1/browser/click", { selector: args.selector });
        if (fallback.ok) return [{ type: "text", text: JSON.stringify({ clicked: args.selector, mode: "tier1_http" }) }];
        throw cdpErr;
      }
    }
    case "browser_fill": {
      try {
        const page = await ensurePage();
        await page.locator(args.selector).fill(args.value, { timeout: Number(args.timeout_ms || 15000) });
        return [{ type: "text", text: JSON.stringify({ filled: args.selector }) }];
      } catch (cdpErr) {
        const fallback = await post("/v1/browser/fill", { selector: args.selector, value: args.value });
        if (fallback.ok) return [{ type: "text", text: JSON.stringify({ filled: args.selector, mode: "tier1_http" }) }];
        throw cdpErr;
      }
    }
    case "browser_get_text": {
      const page = await ensurePage();
      const text = await page.locator(args.selector || "body").innerText({ timeout: 15000 });
      return [{ type: "text", text: text.slice(0, 30000) }];
    }
    case "browser_get_url": {
      try {
        const page = await ensurePage();
        return [{ type: "text", text: JSON.stringify({ url: redactUrl(page.url()), title: await page.title() }) }];
      } catch {
        const st = await (await request("/v1/browser/state")).json();
        return [{ type: "text", text: JSON.stringify({ url: redactUrl(st.url || ""), title: st.title || "", mode: "tier1_http" }) }];
      }
    }
    case "browser_evaluate": {
      if (String(args.script || "").length > 12000) throw new Error("JavaScript excede 12.000 caracteres.");
      try {
        const page = await ensurePage();
        const value = await page.evaluate(source => (0, eval)(source), args.script);
        return [{ type: "text", text: JSON.stringify(value === undefined ? null : value).slice(0, 30000) }];
      } catch {
        const res = await post("/v1/browser/evaluate", { script: args.script });
        return [{ type: "text", text: String(res.value ?? "null").slice(0, 30000) }];
      }
    }
    case "browser_screenshot": {
      const page = await ensurePage();
      const image = await page.screenshot({ fullPage: Boolean(args.full_page), type: "png", timeout: 30000 });
      return [{ type: "image", data: image.toString("base64"), mimeType: "image/png" }];
    }
    case "browser_wait_for_selector": {
      const page = await ensurePage();
      const state = ["attached", "detached", "visible", "hidden"].includes(args.state) ? args.state : "visible";
      await page.locator(args.selector).waitFor({ state, timeout: Number(args.timeout_ms || 15000) });
      return [{ type: "text", text: JSON.stringify({ selector: args.selector, state, found: true }) }];
    }
    case "browser_list_tabs": {
      const b = await ensureBrowser();
      const pages = b.contexts().flatMap(context => context.pages());
      return [{ type: "text", text: JSON.stringify(await Promise.all(pages.map(async (page, index) => ({
        index, active: page === activePage, url: redactUrl(page.url()), title: await page.title()
      })))) }];
    }
    case "browser_network_log": {
      const limit = Math.max(1, Math.min(200, Number(args.limit || 100)));
      const events = networkEvents.slice(-limit);
      if (args.clear) networkEvents.length = 0;
      return [{ type: "text", text: JSON.stringify(events) }];
    }
    case "browser_reload": {
      try {
        const page = await ensurePage();
        await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
        return [{ type: "text", text: JSON.stringify({ reloaded: true, url: redactUrl(page.url()) }) }];
      } catch {
        const res = await post("/v1/browser/reload", {});
        return [{ type: "text", text: JSON.stringify({ reloaded: Boolean(res.ok), mode: "tier1_http" }) }];
      }
    }
    case "browser_cdp_send": {
      const page = await ensurePage();
      if (!/^[A-Za-z][A-Za-z0-9_]*\.[A-Za-z][A-Za-z0-9_]*$/.test(args.method))
        throw new Error("CDP method must use Domain.command notation.");
      const session = await page.context().newCDPSession(page);
      try {
        const result = await session.send(args.method, args.params || {});
        return [{ type: "text", text: JSON.stringify(result).slice(0, 60000) }];
      } finally {
        await session.detach().catch(() => {});
      }
    }
    case "browser_session_state": {
      const page = await ensurePage();
      const context = page.context();
      const cookies = await context.cookies();
      const localStorageKeys = await page.evaluate(() => Object.keys(localStorage));
      return [{ type: "text", text: JSON.stringify({
        url: redactUrl(page.url()),
        title: await page.title(),
        cookieCount: cookies.length,
        cookies: cookies.map(cookie => ({ name: cookie.name, domain: cookie.domain, path: cookie.path, expires: cookie.expires, httpOnly: cookie.httpOnly, secure: cookie.secure, sameSite: cookie.sameSite, value: "[stored]" })),
        localStorageKeys,
        persistence: "Chromium WebView app-private profile; CookieManager.flush() on page lifecycle"
      }) }];
    }

    // --- Vault ---
    case "vault_list_keys":
      return [{ type: "text", text: JSON.stringify(await (await request("/v1/vault/names")).json()) }];
    case "vault_store_secret":
      return [{ type: "text", text: JSON.stringify(await post("/v1/vault/put", args)) }];
    case "vault_read_secret":
      return [{ type: "text", text: JSON.stringify(await post("/v1/vault/get", args)) }];
    case "vault_delete_secret":
      return [{ type: "text", text: JSON.stringify(await post("/v1/vault/delete", args)) }];

    // --- Virtual Display ---
    case "vdisplay_adb_pair":
      return [{ type: "text", text: await runPython(VDISPLAY_SCRIPT, ["pair", String(args.host_port), String(args.code)]) }];
    case "vdisplay_adb_connect":
      return [{ type: "text", text: await runPython(VDISPLAY_SCRIPT, ["connect", String(args.host_port)]) }];
    case "vdisplay_status":
      return [{ type: "text", text: await runPython(VDISPLAY_SCRIPT, ["status"]) }];
    case "vdisplay_create": {
      const cli = ["create"];
      if (args.width) cli.push("--width", String(args.width));
      if (args.height) cli.push("--height", String(args.height));
      if (args.density) cli.push("--density", String(args.density));
      if (args.secure === false) cli.push("--no-secure");
      if (args.own_content_only === false) cli.push("--no-own-content");
      return [{ type: "text", text: await runPython(VDISPLAY_SCRIPT, cli) }];
    }
    case "vdisplay_destroy":
      return [{ type: "text", text: await runPython(VDISPLAY_SCRIPT, ["destroy"]) }];
    case "vdisplay_launch_app": {
      const cli = ["launch", String(args.package)];
      if (args.display_id) cli.push("--display-id", String(args.display_id));
      return [{ type: "text", text: await runPython(VDISPLAY_SCRIPT, cli) }];
    }
    case "vdisplay_tap": {
      const cli = ["tap", String(args.x), String(args.y)];
      if (args.display_id) cli.push("--display-id", String(args.display_id));
      return [{ type: "text", text: await runPython(VDISPLAY_SCRIPT, cli) }];
    }
    case "vdisplay_swipe": {
      const pyDir = path.dirname(VDISPLAY_SCRIPT);
      const py = [
        "-c",
        `import json,sys; sys.path.insert(0,${JSON.stringify(pyDir)}); from virtual_display import VirtualDisplayController; `
        + "a=json.loads(sys.argv[1]); print(json.dumps(VirtualDisplayController().swipe(a['x1'],a['y1'],a['x2'],a['y2'],a.get('duration_ms',300),a.get('display_id'))))",
        JSON.stringify(args)
      ];
      const { stdout } = await execFileAsync("python3", py, { timeout: 20000 });
      return [{ type: "text", text: stdout.trim() }];
    }
    case "vdisplay_text": {
      const pyDir = path.dirname(VDISPLAY_SCRIPT);
      const py = [
        "-c",
        `import json,sys; sys.path.insert(0,${JSON.stringify(pyDir)}); from virtual_display import VirtualDisplayController; `
        + "a=json.loads(sys.argv[1]); print(json.dumps(VirtualDisplayController().text(a['text'],a.get('display_id'))))",
        JSON.stringify(args)
      ];
      const { stdout } = await execFileAsync("python3", py, { timeout: 20000 });
      return [{ type: "text", text: stdout.trim() }];
    }
    case "vdisplay_keyevent": {
      const pyDir = path.dirname(VDISPLAY_SCRIPT);
      const py = [
        "-c",
        `import json,sys; sys.path.insert(0,${JSON.stringify(pyDir)}); from virtual_display import VirtualDisplayController; `
        + "a=json.loads(sys.argv[1]); print(json.dumps(VirtualDisplayController().keyevent(a['keycode'],a.get('display_id'))))",
        JSON.stringify(args)
      ];
      const { stdout } = await execFileAsync("python3", py, { timeout: 20000 });
      return [{ type: "text", text: stdout.trim() }];
    }
    case "vdisplay_screenshot": {
      const tmp = path.join(os.tmpdir(), `vdisplay-${Date.now()}.png`);
      try {
        const cli = ["screenshot", tmp];
        if (args.display_id) cli.push("--display-id", String(args.display_id));
        await runPython(VDISPLAY_SCRIPT, cli);
        const buf = await readFile(tmp);
        return [{ type: "image", data: buf.toString("base64"), mimeType: "image/png" }];
      } finally {
        await unlink(tmp).catch(() => {});
      }
    }

    // --- FlowStore & Durable Job Queue ---
    case "flow_list":
      return [{ type: "text", text: await runPython(FLOWSTORE_SCRIPT, ["list"], 60000) }];
    case "flow_get":
      return [{ type: "text", text: await runPython(FLOWSTORE_SCRIPT, ["show", String(args.name)], 60000) }];
    case "flow_save":
      return [{ type: "text", text: await runPython(FLOWSTORE_SCRIPT, ["save", JSON.stringify(args)], 60000) }];
    case "flow_replay": {
      const cli = ["replay", String(args.name)];
      if (args.overrides && typeof args.overrides === "object") {
        for (const [k, v] of Object.entries(args.overrides)) cli.push("--var", `${k}=${v}`);
      }
      if (args.return_to_termux) cli.push("--return-to-termux");
      return [{ type: "text", text: await runPython(FLOWSTORE_SCRIPT, cli, 60000) }];
    }
    case "job_enqueue": {
      const cli = ["enqueue", String(args.flow_name), JSON.stringify(args.steps)];
      if (args.job_id) cli.push("--job-id", String(args.job_id));
      return [{ type: "text", text: await runPython(RUNTIME_SCRIPT, cli, 30000) }];
    }
    case "job_status": {
      const cli = ["status"];
      if (args.job_id) cli.push("--job-id", String(args.job_id));
      return [{ type: "text", text: await runPython(RUNTIME_SCRIPT, cli, 30000) }];
    }
    case "job_run": {
      const cli = ["run", String(args.job_id)];
      if (args.no_wait) cli.push("--no-wait");
      return [{ type: "text", text: await runPython(RUNTIME_SCRIPT, cli, 120000) }];
    }
    case "job_pause": {
      const cli = ["pause", String(args.job_id)];
      if (args.reason) cli.push("--reason", String(args.reason));
      return [{ type: "text", text: await runPython(RUNTIME_SCRIPT, cli, 30000) }];
    }
    case "job_resume":
      return [{ type: "text", text: await runPython(RUNTIME_SCRIPT, ["resume", String(args.job_id)], 120000) }];
    default:
      throw new Error("Unknown tool: " + name);
  }
}

function send(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  let message;
  try { message = JSON.parse(line); }
  catch { continue; }
  if (message.method === "notifications/initialized") continue;
  const id = message.id;
  try {
    if (message.method === "initialize") {
      send({ jsonrpc: "2.0", id, result: {
        protocolVersion: PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "autamedica-android", version: "0.9.3" }
      }});
    } else if (message.method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
    } else if (message.method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools } });
    } else if (message.method === "tools/call") {
      try {
        const content = await callTool(message.params.name, message.params.arguments || {});
        send({ jsonrpc: "2.0", id, result: { content, isError: false } });
      } catch (error) {
        send({ jsonrpc: "2.0", id, result: {
          content: [{ type: "text", text: String(error.message || error) }],
          isError: true
        } });
      }
    } else if (id !== undefined) {
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
    }
  } catch (error) {
    if (id !== undefined) send({ jsonrpc: "2.0", id, error: { code: -32603, message: String(error.message || error) } });
  }
}
