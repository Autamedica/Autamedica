# Autamedica Android Companion

Companion Android nativo para Codex CLI dentro de Debian/Termux. Combina Android AccessibilityService, Chromium WebView del sistema, CDP autenticado y Playwright Core mediante MCP STDIO.

## Arquitectura

- Android AccessibilityService: árbol de accesibilidad, acciones, gestos y capturas.
- Chromium Android WebView: navegador con acceso normal a Internet mediante Wi-Fi o datos móviles.
- Control Android: servidor autenticado en `127.0.0.1:18765` (siempre activo) y, cuando la VPN de Tailscale está conectada, un listener adicional únicamente en la IPv4 Tailscale `100.64.0.0/10:18765` (`tailscale*`/`tun*`/`utun*`). Nunca se bindea a `0.0.0.0`, Wi-Fi, LAN ni datos móviles.
- CDP de Chromium: socket abstracto nativo de WebView, conectado a través de un proxy TCP autenticado **exclusivamente en loopback `127.0.0.1:18766`** (`cdpLoopbackOnly: true`). No se expone por Tailscale.
- MCP STDIO: ejecutado por Codex en Debian proot.
- Playwright Core 1.65.1: se conecta a CDP y ofrece API Page/Locator además de comandos CDP directos.
- ADB solo se usa para instalación, actualización y depuración inicial. No se necesita durante la operación normal.

## Navegador e Internet

El navegador usa el motor Chromium WebView instalado/actualizado por Android System WebView. Tiene permiso INTERNET y carga sitios HTTP y HTTPS usando la conexión de red del Xiaomi.

MCP ofrece navegación, selectores Playwright, click, fill, evaluación JavaScript, screenshots, espera de selectores, pestañas, eventos de red y envío directo de cualquier método CDP implementado por el WebView. La API CDP depende de las funciones expuestas por la versión del proveedor Android System WebView; Playwright documenta que connectOverCDP tiene menor fidelidad que su protocolo nativo de conexión.

## Persistencia de sesiones y claves

- Cookies: perfil privado de Android WebView y CookieManager.flush().
- localStorage, IndexedDB y almacenamiento web: perfil privado persistente del WebView.
- Última URL: guardada cifrada para restaurar el navegador.
- Secretos/API keys: bóveda AES-256-GCM con clave no exportable generada por Android Keystore.
- Token MCP/CDP: cifrado en Android Keystore; la copia de trabajo en Debian queda en un archivo con permisos 600, leído por el launcher MCP.
- La app no escribe cookies ni secretos de página en logs.
- La desinstalación de la app borra su perfil y su bóveda: exportá los secretos que debas conservar antes de desinstalar.

## Modo de pantalla apagada

El usuario inicia explícitamente una sesión mediante “Mantener navegador activo con pantalla apagada”. Esto inicia un foreground service Android con notificación persistente y un `PARTIAL_WAKE_LOCK`. El bloqueo mantiene la CPU despierta sin encender la pantalla. La sesión se detiene desde la notificación o desde la app.

Para reducir los cierres agresivos de Xiaomi:
1. En Ajustes > Aplicaciones > Autamedica Companion > Batería, seleccioná “Sin restricciones”.
2. Habilitá Inicio automático para Autamedica Companion en los ajustes de MIUI/HyperOS, si tu versión lo ofrece.
3. Permití las notificaciones del servicio de sesión.

El modo pantalla apagada no utiliza un SCREEN_DIM_WAKE_LOCK ni mantiene encendida la pantalla. El bloqueo parcial mantiene la CPU activa, pero Android Doze, MIUI y el propio sitio web pueden diferir o suspender tráfico/JavaScript. Para trabajos prolongados con red, la exclusión de ahorro de batería del dispositivo mejora la continuidad; no existe API que garantice que el sistema nunca mate un proceso.

## Seguridad y acceso por Tailscale

- Loopback `127.0.0.1:18765` se mantiene siempre activo para Codex/Termux en el propio teléfono.
- Listener Tailscale adicional (`ControlBridgeListenerManager` + `TailscaleNetworkPolicy`):
  - Solo bindea una dirección IPv4 dentro de `100.64.0.0/10` perteneciente a una interfaz VPN (`tailscale*`, `tun*` o `utun*`). Se excluyen explícitamente `wlan*`, `eth*`, `lo` e interfaces celulares (`rmnet*`, `ccmni*`) para evitar exponer CGNAT del operador móvil.
  - Defensa en profundidad: toda conexión entrante en el listener Tailscale se valida por IP origen (`100.64.0.0/10`) **antes** de leer el socket HTTP o despachar al pool. Si el origen está fuera de ese rango, la conexión se cierra sin respuesta.
  - Reconciliación dinámica sin duplicar sockets: si Tailscale se desconecta, el listener Tailscale se cierra mientras loopback sigue vivo; si la IP Tailscale cambia, el listener anterior se cierra y se rebindea a la nueva IP `100.64.0.0/10`.
  - Nunca se usa `0.0.0.0`, ni se escucha en Wi-Fi/LAN/datos móviles.
- **CDP (`127.0.0.1:18766`) permanece loopback-only** en este PR para no ampliar la superficie de depuración remota de WebView.
- Autenticación Bearer de 256 bits con comparación en tiempo constante (`MessageDigest.isEqual`) y HTTP `401 Unauthorized` sin token o con token incorrecto tanto en loopback como en Tailscale.
- La pantalla principal enmascara el token (muestra solo prefijo/sufijo y longitud); nunca se escribe el token, el header `Authorization`, PII ni contenido de pantalla/notificaciones en logs.
- El proxy CDP exige el token antes de abrir el socket abstracto Chromium.
- No abrir puertos en el router ni publicar el token.
- `WebView.setWebContentsDebuggingEnabled(true)` se habilita intencionalmente para CDP. Android documenta que la depuración WebView permite inspeccionar y modificar contenido y que supone una consideración de seguridad; este uso está delimitado al proxy local autenticado.
- No se ocultan límites impuestos por sitios web, WebView, sistema Android, certificados, DRM o controles de seguridad del sitio.

### Verificar acceso por Tailscale (desde un par autorizado en la tailnet)

```bash
# Sin token: debe devolver HTTP 401
curl -sS -o /dev/null -w "%{http_code}\n" "http://<TAILSCALE_IP>:18765/v1/health"

# Con token Bearer (cargado desde archivo privado, sin pegarlo en el comando/chat):
curl -sS -H "Authorization: Bearer $(cat ~/.companion_token)" "http://<TAILSCALE_IP>:18765/v1/health"
```

### Desactivar acceso por Tailscale inmediatamente

- Desconectá la VPN de Tailscale en el teléfono: el listener Tailscale se cierra en el siguiente ciclo de supervisión (≤3 s) y el Control Bridge queda exclusivamente en `127.0.0.1:18765`.
- Adicionalmente, tocá **“Rotar token y revocar conexiones anteriores”** en la app para invalidar el Bearer anterior de inmediato.

## Construcción

GitHub Actions construye el APK debug y ejecuta los tests unitarios JUnit (`:app:testDebugUnitTest`) automáticamente con Android SDK 35, JDK 17 y Gradle 8.9. El artefacto se publica con el nombre `autamedica-android-companion-repair` (incluye `app-debug.apk` y `app-repair.apk`).

## Instalación del APK

Package debug: `com.autamedica.companion.debug`.

ADB puede usarse para transferir e instalar el APK. También se puede descargar e instalar el archivo APK desde Android.

Después de instalar:
1. Abrí Autamedica Companion.
2. Activá “Autamedica Android control” en Ajustes > Accesibilidad.
3. Copiá el token privado en la app.
4. Activá la sesión de navegador en segundo plano para permitir trabajo con la pantalla apagada.
5. Configurá la batería de Xiaomi como “Sin restricciones”.

## Integración MCP (dentro de Debian proot)

El archivo `tools/mcp/install-termux.sh` debe ejecutarse dentro de Debian, que es donde se ejecuta Codex:

```bash
bash tools/mcp/install-termux.sh
```

El instalador garantiza Node.js 22+, instala Playwright Core 1.65.1 sin descargar otro navegador, guarda el token en un archivo privado y actualiza `~/.codex/config.toml`.

Verificar:

```bash
codex mcp list
```

Reiniciar Codex para cargar el servidor MCP.

## Herramientas MCP (Execution Engine 7.0 — v0.9.0)

Resiliencia FGS y recuperación:
- El servidor HTTP (`127.0.0.1:18765` / `18775`) y el proxy CDP (`18766` / `18776`) viven en `CompanionBridgeHost` / `CompanionRuntimeService` (FGS), independientes de `AccessibilityControlService`. Si MIUI suspende Accesibilidad, WebView/CDP, Vault, Notificaciones, Event Bus y `/v1/health` siguen activos y se puede disparar `android_recover_accessibility`.

Accesibilidad Android completa, multi-ventana, multi-display y Batch v5:
- `android_status`, `android_displays`, `android_windows` (apps, dialogs, `ModalBottomSheet`, menús, IME)
- `android_get_ui_tree`, `android_get_ui_compact` *(con `display_id`, `window_id`, `viewport_only`, `visible_only`, `all_windows` y metadatos Compose: `actions`, `customActions`, `heading`, `paneTitle`, `error`, `liveRegion`, `range`, `collection`)*
- `android_a11y_audit` *(auditoría WCAG/Material/TalkBack: labels faltantes, touch targets <48dp, recortes, headings)*
- `android_ui_gate_check` *(detector pasivo de login, 2FA/OTP, biometría, permisos, CAPTCHA o pago en UI nativa)*
- `android_node_action` *(`show_on_screen`, `scroll_to_position`, `set_progress`, `expand`, `collapse`, `dismiss`, `page_*`, `select`, `set_selection`, `copy`, `cut`, `custom_action`)*
- `android_click_element`, `android_click_text`, `android_click_any_text`, `android_set_text` *(con `auto_heal`, `display_id`, `window_id`)*
- `android_scroll`, `android_scroll_until`, `android_ime_action`, `android_keyboard_hide` (`SoftKeyboardController`)
- `android_long_press`, `android_double_tap`, `android_drag`, `android_pinch` *(con `setDisplayId` API 30+)*
- `android_assert_package`, `android_assert_text`, `android_wait_for_text`, `android_wait_gone`, `android_wait_idle`
- `android_events_recent`, `android_events_wait`, `android_global_action`, `android_batch` *(Batch v5 con `if_present`, `dismiss_if_present`, `ui_gate_check`, `wait_idle`, `wait_gone`, `auto_heal`, `display_id`)*
- Notificaciones v2: `android_recent_notifications`, `android_active_notifications`, `android_notification_action`, `android_notification_dismiss`
- HITL + Cola durable SQLite + Flags: `android_execution_state`, `android_execution_transition`, `browser_gate_check`, `browser_session_status`, `browser_session_flush`, `companion_flags_get`, `companion_flags_set`, `job_enqueue`, `job_status`, `job_run`, `job_pause`, `job_resume`
- FlowStore y Virtual Display: `flow_list/get/save/replay`, `vdisplay_*`

Playwright/CDP:
- `browser_status`
- `browser_navigate`
- `browser_click`
- `browser_fill`
- `browser_get_text`
- `browser_get_url`
- `browser_evaluate`
- `browser_screenshot`
- `browser_wait_for_selector`
- `browser_list_tabs`
- `browser_network_log`
- `browser_reload`
- `browser_cdp_send` (métodos CDP directos sin lista blanca)

Bóveda:
- `vault_list_keys`
- `vault_store_secret`
- `vault_read_secret`
- `vault_delete_secret`

## Limitaciones reales

WebView comparte el motor Chromium pero no equivale a una instalación desktop de Chrome. Algunas funciones avanzadas de CDP pueden no estar implementadas por el proveedor Android WebView. Playwright `connectOverCDP` es una conexión de fidelidad menor que el protocolo nativo de Playwright. WebAuthn, passkeys, selectores de archivos, permisos de cámara/micrófono, contenido DRM, páginas FLAG_SECURE y algunas APIs del sistema dependen del soporte Android/WebView y de la autorización del usuario.

## Motor de templates por elementos (`#1090`)

Para eliminar el toque ciego por coordenadas y la tipeada en buscadores, el Companion incorpora un motor declarativo ejecutado sobre el árbol de accesibilidad:

- **Resolución fail-closed (`ElementSelectorResolver`):** busca por `viewId`, texto exacto/parcial, `content-desc` o clase y valida estado (`visible`, `enabled`, `selected`, `checked`, subtítulo). Cada paso devuelve `ok`, `not_found`, `ambiguous` (>1 match: **frena siempre**, nunca elige el primero) o `validation_failed`. Coordenadas solo como fallback explícito y registrado en el reporte (`usedCoordinateFallback: true`).
- **Modo estudio redactado (`GET /v1/study/capture`):** devuelve únicamente estructura accionable (`path`, `viewId`, `class`, `bounds`, flags) redactando texto sensible de mensajes, notificaciones, contraseñas, campos editables y apps de mensajería (`[redacted:len=N]`).
- **Concurrencia, pantalla despierta y parada (`FlowConcurrencyGuard` + `FlowOverlayController`):**
  - Durante una corrida muestra un overlay nativo `TYPE_ACCESSIBILITY_OVERLAY` (**sin permisos extra**) con botón visible **Detener flujo** y `FLAG_KEEP_SCREEN_ON` con timeout automático (restaura el apagado de pantalla al finalizar, fallar o detenerse).
  - Si detecta interacción humana fuera de la ventana de acción propia, cambio inesperado de ventana, pantalla apagada o bloqueo, pausa limpio y reporta en qué paso quedó.
  - Compatible con `#1086`: si Accesibilidad está apagada, devuelve `accessibility_unavailable` y nunca intenta reactivarla.
- **Registro anti-duplicado SQLite (`dedup_deliveries`):** clave `(flow_id, target_key, content_hash)` en `companion_runtime.db` (migración aditiva `DB_VERSION = 2`), consultable y limpiable por Eduardo desde la app o desde el Bridge sin PII en logs.
- **Flujo piloto `whatsapp_forward_groups@1.0.0` (`WhatsAppForwardFlow`):**
  - Enumera filas únicamente haciendo scroll por nodos (**0 tipeo de búsquedas**).
  - Clasifica `GROUP_ACTIVE`, `GROUP_NO_LONGER_PARTICIPANT`, `GROUP_ADMIN_ONLY`, `INDIVIDUAL_CONTACT` y `AMBIGUOUS` (fail-closed: nunca selecciona contactos individuales ni filas ambiguas).
  - Ejecuta **una tanda verificada (`<= 5`) por invocación** (porque WhatsApp cierra el picker al enviar), exige `expected_package == com.whatsapp` antes de cada acción, valida antes de enviar (`seleccionados == esperados`, `0` excluidos, `0` contactos, `0` duplicados), exige `authorized_to_send: true`, **confirma el cierre del picker / desaparición de `Enviar` y chips** antes de escribir en `dedup_deliveries` (`send_unconfirmed` si no cierra en 5 s, sin duplicar estado), y devuelve `batch_completed` (si quedan `pending`) o `completed` con denominador completo.
- **Endpoints Bridge (mismo loopback + Tailscale `100.64.0.0/10` + Bearer de `#1085`, sin shell ni puertos nuevos):**
  - `GET /v1/templates`
  - `GET /v1/study/capture?display_id=0&window_id=-1`
  - `GET /v1/runs/status`
  - `GET /v1/dedup/list?flow_id=&limit=100`
  - `POST /v1/templates/run`
  - `POST /v1/runs/stop`
  - `POST /v1/dedup/clear`

## Integración Shizuku persistente (v0.9.3)

Companion integra el SDK oficial de Shizuku (`ShizukuProvider` + `ShizukuShellUserService` en modo `daemon=true`) gestionado por `ShizukuBridgeManager` dentro del Foreground Service (`CompanionRuntimeService`).

### Cómo funciona la persistencia y autorreparación

- Listeners sticky (`BinderReceived` / `BinderDead` / `PermissionResult`) y watchdog cada 15 s que verifica el binder vivo (`pingUid()`) y reenlaza el `UserService` automáticamente con backoff exponencial (2 s → 4 s → 8 s → 15 s → 30 s).
- Notificación accionable si MIUI o un reinicio detienen `shizuku_server`, con acceso directo a Shizuku y a Opciones de desarrollador.
- Reintento automático ante `DeadObjectException` durante una llamada `/v1/shizuku/exec`.

### Seguridad de red (loopback vs Tailscale)

- **Solo lectura en loopback + Tailscale (con Bearer):** `GET /v1/health` (campo `shizuku`) y `GET /v1/shizuku/status`.
- **Estrictamente solo loopback (`127.0.0.1`):** `POST /v1/shizuku/exec`, `POST /v1/shizuku/reconnect` y `POST /v1/shizuku/request_permission`. Cualquier llamada desde Tailscale devuelve HTTP `403` (`reason: "loopback_only"`).
- Salida truncada a un máximo de `262144` bytes (default `65536`) y timeout máximo de `20000` ms (default `10000`), sin registrar comandos ni salidas en logcat.

### Checklist MIUI (Android 13 sin root)

1. Aplicar **Batería → Sin restricciones**, **Inicio automático** y candado en **Recientes** tanto a **Autamedica Companion** como a **Shizuku** (`moe.shizuku.privileged.api`).
2. En **Opciones de desarrollador**, activar **Depuración inalámbrica** (en red Wi-Fi estable), **Depuración USB** y **Depuración USB (Ajustes de seguridad)**.
3. Abrir Autamedica Companion y tocar **“4. Autorizar / Reconectar Shizuku”** para otorgar permiso permanente en Shizuku.
4. **Límite real tras reinicio (reboot):** sin root, Android 13 detiene `adbd` y `shizuku_server` al reiniciar el teléfono. Companion mostrará una notificación tras el arranque (`BootReceiver`) y volverá a enlazar el `UserService` automáticamente apenas reactives Depuración inalámbrica e inicies Shizuku.

## 12 capacidades nativas equivalentes a Termux:API (`#1322`)

Companion incorpora 12 capacidades nativas en Android expuestas por el Control Bridge con la misma autenticación Bearer vigente (sin token válido: HTTP `401 Unauthorized`):

1. **Batería:** `GET /v1/native/battery` (nivel, estado de carga, fuente, temperatura, voltaje, salud).
2. **Wake-lock acotado:** `GET /v1/native/wakelock`, `POST /v1/native/wakelock/acquire` (máx. 600 s con auto-liberación), `POST /v1/native/wakelock/release`.
3. **Wi-Fi info:** `GET /v1/native/wifi` (conexión, SSID/BSSID cuando `ACCESS_FINE_LOCATION` y ubicación lo permiten, IP, velocidad de enlace y señal).
4. **Notificaciones propias de Companion:** `GET /v1/native/notifications`, `POST /v1/native/notifications/post`, `POST /v1/native/notifications/cancel` (aisladas por tag `companion_native`; no lee notificaciones de otras apps).
5. **Clipboard:** `GET /v1/native/clipboard`, `POST /v1/native/clipboard` (y `/v1/clipboard` existente), sin registrar contenido en logs.
6. **Dialog:** `POST /v1/native/dialog` (`confirm`, `text`, `select` single/multi) con timeout acotado y cancelación distinguibles.
7. **Cámara sin app del sistema:** `GET /v1/native/camera/list`, `POST /v1/native/camera/capture` (Camera2 trasera/frontal headless), `GET /v1/native/camera/photo?id=<photoId>`.
8. **Ubicación:** `GET /v1/native/location`, `POST /v1/native/location` (`accuracy`: `high`/`balanced`/`coarse`, timeout acotado, coordenadas/precisión/antigüedad sin registrar en logs).
9. **Job-scheduler persistente:** `GET /v1/native/jobs`, `POST /v1/native/jobs/schedule` (`once`/`periodic`, restricciones red/carga/batería/idle, sobrevive reinicio del proceso vía `JobScheduler` + SQLite), `POST /v1/native/jobs/cancel`, `DELETE /v1/native/jobs/<id>`.
10. **Toast:** `POST /v1/native/toast` (`duration`: `short`/`long`).
11. **Vibrate:** `POST /v1/native/vibrate` (duración o patrón acotados), `POST /v1/native/vibrate/cancel`.
12. **Huella / aprobación en pantalla:** `GET /v1/native/approval/status`, `POST /v1/native/approval` (alias `POST /v1/native/fingerprint`), devuelve `approved`/`rejected`/`cancelled`/`timeout` y actúa como puerta opcional para cámara, ubicación y clipboard vía flags (`native_require_approval_camera`, `native_require_approval_location`, `native_require_approval_clipboard`) o `require_approval: true`.

Endpoints de soporte transversal:
- `GET /v1/native/permissions` y `POST /v1/native/permissions/request` (permisos runtime por capacidad).
- `GET /v1/native/audit` (auditoría por invocación: capacidad, acción, resultado, duración y uso de aprobación, sin contenido sensible).
