# Autorreparación de Capas del Motor de Agentes (Integración N1 — Ref #1483)

Sistema de chequeo cada 5 minutos, autorreparación segura y escalamiento con tarjeta lista para las **6 capas críticas** del motor de agentes en Termux/Debian.

> **Estado**: código, wrappers cron, runbook y pruebas CI en el repositorio. **Mergeado no es producción**: la activación del cron en el dispositivo requiere correr `install-cron-5m.sh` en la sesión de Termux/Debian del equipo.

## Matriz 6/6 de capas monitoreadas

| # | Layer ID | Capa | Healthcheck | Autorreparación segura | Gate Eduardo (tarjeta lista) | Referencia privada de credenciales (nunca por valor) |
|---|----------|------|-------------|------------------------|------------------------------|------------------------------------------------------|
| 1 | `tailscale_funnel` | Tailscale Funnel | PID + socket `tailscaled.sock`, `tailscale status --json` (`BackendState=Running`), `tailscale funnel status` (`Funnel on` → `127.0.0.1:8765`), y `GET <MCP_PUBLIC_URL>/health` | Detecta `funnel_zombie` (PID/socket colgado, ruta caída o 502 público con MCP local 200), reinicia `tailscaled` y reaplica `tailscale funnel --bg --https=443 http://127.0.0.1:8765` | `NeedsLogin` / `NeedsMachineAuth` (`gate_login`) o env OAuth incompleto (`gate_secret`) | `MCP_ENV_FILE` (`/data/data/com.termux/files/home/.config/mcp-termux-gemini/env`, `chmod 600`) |
| 2 | `mcp_termux_8765` | MCP Termux 8765 | `GET http://127.0.0.1:8765/health` (HTTP 200 + `oauth_configured=true`) | Limpia PID colgado y relanza `~/mcp-termux-gemini/termux/start.sh` con `MCP_START_TUNNEL=0` | Falta `MCP_ENV_FILE` u `oauth_configured!=true` (`gate_secret`) | `MCP_ENV_FILE` (`/data/data/com.termux/files/home/.config/mcp-termux-gemini/env`) |
| 3 | `companion_18765` | Companion 18765 | `GET http://127.0.0.1:18765/v1/health` (fallback `18775`) con `Authorization: Bearer` | Reabre la app Companion vía `COMPANION_RESTART_CMD` (`/usr/local/bin/android-open com.autamedica.companion.debug`) y revalida `/v1/health` | Token ausente/401/403 (`gate_secret`) o Accesibilidad/MIUI revocada | `AUTAMEDICA_ANDROID_TOKEN_PATH` (`/root/.local/share/autamedica-android/bridge.token`) o env `AUTAMEDICA_ANDROID_TOKEN` |
| 4 | `ssh_8022` | SSH 8022 | Conexión TCP a `127.0.0.1:8022` + banner `SSH-2.0-` | Relanza `sshd` y revalida banner | Falla persistente tras tope horario (`auto_heal_exhausted`) | Llaves SSH privadas en Termux (`~/.ssh`, nunca leídas por este motor) |
| 5 | `gemini_quota` | Cuota Gemini por cuenta | Consulta no interactiva `agy usage` en cada cuenta configurada (`/root`, `/root/home-marques`, opcional `/root/home-autamedica12`) | Failover automático: actualiza puntero `active-gemini-account.json` a la cuenta con mayor saldo disponible | 0/N cuentas con cuota disponible (`quota_exhausted`) | Perfiles privados por cuenta (`HOME=/root`, `HOME=/root/home-marques`) |
| 6 | `gemini_web_login` | Login Gemini web | Estado autenticado por cuenta + `GET http://127.0.0.1:8765/.well-known/oauth-protected-resource` | Failover a cuenta secundaria autenticada si la primaria venció | Todas las cuentas requieren login interactivo (`gate_login`) — **nunca** intenta bypass ni guarda contraseñas | Lanzadores privados (`/root/agy-login-watcher.sh`, `/root/agy-autamedica.sh`, `/root/agy-marques.sh`) |

## Garantías operativas (criterios de aceptación #1483)

1. **Denominador exacto `6/6`**: cada corrida evalúa todas las capas en orden de dependencias (`ssh_8022` → `mcp_termux_8765` → `tailscale_funnel` → `companion_18765` → `gemini_quota` → `gemini_web_login`) y publica `denominator: { healthy, total: 6, label: "N/6" }`.
2. **Funnel zombie detectado y revivido `< 10 min` sin Eduardo**: con cadencia de 5 min y confirmación inmediata dentro del mismo ciclo (2 re-probes separados por 3 s), un Funnel zombie confirmado se revive en el mismo tick (~5–6 min peor caso desde la inyección) siempre que `MCP_ENV_FILE` y `oauth_configured=true` cumplan el gate de seguridad.
3. **0 falsos positivos en 24h**: toda falla transitoria de 1 muestra (lag de red, batería baja, pico breve de carga) es absorbida por el re-probe de confirmación (`confirmAttempts = 2`) sin disparar reinicios, escalamientos ni notificaciones. Además se aplican cooldown (`300s`) y tope anti-tormenta (`3` autorreparaciones/hora por capa).
4. **Reporte solo por cambio material**: las corridas estables (`6/6` sin transición) o escalamientos ya abiertos sin cambio de `cardId` producen `materialChange: false` y `shouldNotify: false` (salida vacía en `run-self-heal-5m.sh`). Solo se emite reporte cuando ocurre:
   - recuperación automática (`auto_recovered` / `failover_recovered`),
   - escalamiento nuevo (`escalated`) con tarjeta lista para Eduardo,
   - resolución de escalamiento (`resolved`),
   - cambio de cuenta activa o cambio de denominador (`N/6`).
5. **Cero secretos en código, estado, logs o tarjetas**: `redactSecrets()` y `redactDeep()` sanean cabeceras Bearer, JWTs, tokens prefijados y asignaciones `KEY=VALUE` antes de persistir `self-heal-state.json` (`chmod 600`) o emitir tarjetas.

## Archivos del motor

- `scripts/ops/agent-engine/self-heal-config.mjs` — Definición canónica de las 6 capas y configuración por variables/rutas privadas.
- `scripts/ops/agent-engine/layer-probes.mjs` — Healthchecks y acciones de autorreparación con dependencias inyectables.
- `scripts/ops/agent-engine/escalation-card.mjs` — Generador de tarjetas listas para Eduardo y saneamiento de secretos.
- `scripts/ops/agent-engine/self-heal-engine.mjs` — Orquestador 6/6, confirmación anti-falsos-positivos, estado persistente y drill `funnel-zombie`.
- `scripts/ops/agent-engine/run-self-heal-5m.sh` — Runner cada 5 min con lock atómico, recuperación de lock huérfano y rotación de logs (>1 MB).
- `scripts/ops/agent-engine/install-cron-5m.sh` — Instalador idempotente del cron `*/5 * * * *` (preserva `phone-guard` y otros crons).
- `scripts/ops/agent-engine/self-heal-engine.test.mjs` — Suite `node:test` ejecutada en GitHub Actions (incluye simulación 24h / 288 ticks).
- `.github/workflows/agent-engine-self-heal-ci.yml` — Workflow CI dedicado en GitHub Actions.

## Uso y activación en el dispositivo (post-merge)

> **Regla dura**: no compilar ni ejecutar suites de test en el teléfono; toda validación corre en GitHub Actions.

Inspección de solo lectura (sin reiniciar servicios):

```bash
bash scripts/ops/agent-engine/run-self-heal-5m.sh --status
```

Simulación controlada de Funnel zombie en sandbox (sin mutar procesos reales):

```bash
node scripts/ops/agent-engine/self-heal-engine.mjs --drill funnel-zombie
```

Previsualizar o instalar el cron cada 5 min (preservando entradas existentes):

```bash
bash scripts/ops/agent-engine/install-cron-5m.sh --dry-run
bash scripts/ops/agent-engine/install-cron-5m.sh
```

Desinstalar el cron sin tocar otras tareas programadas:

```bash
bash scripts/ops/agent-engine/install-cron-5m.sh --uninstall
```
