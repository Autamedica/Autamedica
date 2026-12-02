# Jordan + Farmacia Express — Día 12: Contingencias, Rollback y Cierre del Plan

- **Fecha de emisión:** 2026-12-02 (UTC)
- **Alcance:** Cierre documental de la hoja de ruta Días 1–12 para Argentina (`AR/MLA/ARS`) y Brasil (`BR/MLB/BRL`), procedimientos de contingencia operativa/financiera y matriz formal de habilitación.
- **Estado de implementación técnica (Días 1–8):** **COMPLETADO EN CÓDIGO, MIGRACIONES Y DESPLIEGUE SELECTIVO DE PRODUCCIÓN.**
- **Estado comercial (Gate Día 11):** **`NO-GO` HASTA FIRMA DE EVIDENCIA EXTERNA (E2E AR/BR + SECRETOS RUNTIME + EXTRACTOS REALES).** Este documento no sustituye el gate ni habilita operación comercial por sí mismo.

> **Regla de autoridad única:** El estado operativo en vivo de los flujos se gobierna exclusivamente desde `public.platform_operational_switches` (fila `global`) en `/admin`. Ningún estado estático en Markdown activa ni bloquea despliegues.

---

## 1. Estado consolidado de los 12 días (al 2026-12-02)

| Día | Objetivo | PRs integrados en `main` | Estado en Producción (DB / Edge / Web) | Estado efectivo |
| --- | --- | --- | --- | --- |
| 1 | Auditoría y baseline | `#921` | Documental | **DONE** |
| 2 | Presencia médica (`heartbeat <90s` O `FCM`) | `#922`, `#944` | `20261119170000` (`46799152391`) y `20261128170000` (`46799157779`) aplicadas + Web desplegado | **DONE (código + prod)** |
| 3 | Wake-up FCM, limpieza segura y concurrencia | `#924`, `#945`, `#946` | `20261128210000` (`46799260450`) y `20261201090000` (`46799423120`) aplicadas; `send-push-notification` (`46799528455`) y `create-call` (`46799623529`) desplegadas | **BLOCKED externo** (`PUSH_DISPATCH_SECRET` vs Vault + prueba push en dispositivo QA) |
| 4 | QR individual por acrílico y preflight | `#934`, `#944` | `20261128180000` (`46799162364`) aplicada + Web desplegado | **DONE (código + prod)** |
| 5 | Ledger doble partida y clave compuesta | `#935` | `20261129090000` (presente en prod) y `20261129090500` (`46799417845`) aplicadas | **PARTIAL** (falta readback real MLA/MLB sandbox) |
| 6 | Reembolsos idempotentes AR y BR | `#942` (BR) + PR binacional AR/BR | `20261129100000` (`46799522682`) aplicada; extensión AR/MLA (`20261202031500`) + `argentina-broker.ts` `refund_payment` | **PARTIAL** (código AR+BR completo; falta prueba sandbox MLA y MLB) |
| 7 | Conciliación financiera y destino partner | `#938` + PR binacional AR/BR | `20261129120000` (`46799618994`) aplicada; registro privado `commercial_referral_partner_payout_destinations` (`20261202031500`) | **PARTIAL** (motor completo fail-closed; faltan extractos reales AR/BR y alta verificada de destino Jordan) |
| 8 | Recuperación anónima con rate limit distribuido | `#937` | `20261129130000` (`46799167590`) aplicada + Web desplegado | **DONE (código + prod)** (pendiente prueba de carga/IP en borde Cloudflare) |
| 9 | E2E Web AR + BR | `#932` (spec), `#918` (simulador) | Sin corrida sandbox AR+BR completa | **BLOCKED externo** |
| 10 | E2E Android AR + BR | `#933` (regresión), `#950` (`v1.2.47 / code 57` en Play Producción `46785604042`) | App publicada; sin trazas E2E físicas completas AR/BR Jordan | **PARTIAL** |
| 11 | Habilitación controlada (`GO / NO-GO`) | `#933` | Switches globales en `true` desde `2026-11-14`; gate formal sin firma | **NO-GO** |
| 12 | Contingencias y cierre | Este documento | Runbook operativo y matriz de cierre documentados | **DOCUMENTED / GATE OPEN** |

---

## 2. Manual de contingencias operativas y rollback

### C-01 — Contención inmediata de tráfico comercial (Kill-switch sin despliegue)
- **Disparador:** Doble cobro, tasa anómala de reembolsos, caída de PSP, error masivo de despacho o incidente de privacidad/seguridad.
- **Acción (< 2 minutos):**
  1. Ingresar a `/admin` → **Control de Cobros y Operaciones en Vivo** (`PaymentGovernancePanel`).
  2. Desactivar, con motivo obligatorio (`>= 12` caracteres), según el alcance afectado:
     - `jordan_qr_payments_enabled = false` (bloquea nuevos checkouts QR Jordan).
     - `pharmacy_express_payments_enabled = false` (bloquea nuevos checkouts Farmacia Express).
     - `global_pix_mp_payments_enabled = false` (bloquea creación de nuevas preferencias Mercado Pago).
     - `dispatch_engine_enabled = false` (pausa emisión de nuevas ofertas a médicos).
  3. Verificar registro en `audit_logs` y conservar el estado previo documentado.
- **Garantía sobre operaciones en curso:** Apagar estos switches detiene nuevas altas/checkouts/ofertas, **sin cortar videollamadas activas ni borrar pagos o trazas financieras**.

### C-02 — Fallo de autenticación FCM (`HTTP 401` entre `pg_net` y `send-push-notification`)
- **Síntoma:** `dispatch_push_attempts` acumula `http_status = 401`; médicos con app en segundo plano no reciben ofertas push.
- **Diagnóstico:** El secreto runtime `PUSH_DISPATCH_SECRET` de Supabase Edge Functions no coincide con `autamedica_push_dispatch_secret` en Vault.
- **Resolución:**
  1. Generar o leer el secreto acordado y actualizarlo en **ambos** lados: Supabase Vault (`autamedica_push_dispatch_secret`) y Supabase Edge Functions Secrets (`PUSH_DISPATCH_SECRET`).
  2. Ejecutar prueba controlada con `userId` inválido vía `pg_net`: el resultado obligatorio es **`HTTP 400`** (autenticación aceptada y payload rechazado antes de invocar Firebase), **nunca `401`**.
  3. Confirmar recepción de oferta de 30 s en dispositivo Android QA en segundo plano.
- **Mitigación temporal:** Mientras los médicos mantengan abierto el portal Web (`DoctorsPortalFrame`), el heartbeat global cada 30 s sostiene elegibilidad por guardia activa.

### C-03 — Desacople entre despliegue Web (Cloudflare) y esquema Supabase
- **Regla estricta:** `Production Deploy` despliega Cloudflare Pages en cada `push` a `main`, pero **no aplica migraciones SQL automáticamente**.
- **Procedimiento obligatorio para PRs con migraciones:**
  1. Verificar `Migration Replay - Disposable Database Audit` en verde antes de mergear.
  2. **Prohibido ejecutar `supabase db push` global** contra producción mientras exista divergencia histórica en `schema_migrations` (`JR-002`).
  3. Aplicar cada migración nueva en orden cronológico mediante el workflow manual `supabase-apply-migration.yml` (`target_env=production`) inmediatamente después del merge.
  4. Si se modificaron Edge Functions, ejecutar `supabase-deploy-functions.yml` especificando cada función modificada con `sync_memed_mobile_secrets=false` (salvo cambio explícito de Memed).

### C-04 — Fallo, timeout o disputa en reembolsos (AR/MLA o BR/MLB)
- **Regla de idempotencia:**
  - Ante timeout o estado `pending`, **nunca generar una nueva clave idempotente**: reintentar con la misma clave registrada en `pharmacy_dispatch_refund_attempts` y consultar readback del pago (`get_payment` en broker MLA para AR; `GET /v1/payments/{id}` en MLB para BR).
  - Solo ante rechazo terminal (`rejected` / `failed`) se permite emitir un nuevo intento numerado (`attempt_no + 1`).
- **Contracargos (`charged_back`):** Nunca invocar `/refunds` sobre un pago disputado. Registrar el caso desde `GET /v1/chargebacks/{case_id}` con su `amount` verificado antes de imputar asiento o conciliación.
- **Solicitudes con médico asignado o llamada iniciada:** El sistema bloquea reembolso automático (`pharmacy_refund_not_eligible_after_assignment_or_call`). Cualquier excepción requiere resolución financiera manual documentada fuera del carril automático.

### C-05 — Discrepancia en conciliación financiera (Día 7)
- **Regla fail-closed:** Nunca marcar manualmente como `settled` un movimiento sin:
  1. Lote de extracto con huella `source_sha256` inmutable.
  2. Atestación `platform_admin` mediante `verify_jordan_reconciliation_batch_source` para **todos** los lotes fuente que financian la obligación.
  3. Coincidencia exacta de país, moneda, monto y `beneficiary_reference` contra `doctors.payout_*` (honorarios) o `commercial_referral_partner_payout_destinations` verificado (comisiones Jordan).
- **Si un movimiento queda en `observed`:** Auditar `observation_code` (`partner_payout_destination_not_configured`, `partner_beneficiary_reference_mismatch`, `country_or_beneficiary_mismatch`) y resolver la fuente/registro antes de reasignar. Nunca borrar ni editar filas append-only.

### C-06 — Timeout o degradación de proveedores clínicos (Farmalink AR / Memed BR / SFU WebRTC)
- **Farmalink / CUIR (AR):** Ante timeout sin CUIR confirmado, **no reemitir a ciegas**; ejecutar primero la ruta de recuperación/conciliación (`farmalink.recovery.service.ts` / `/api/admin/farmalink/reconcile`).
- **Memed / VIDaaS (BR):** No considerar emitido un atestado/receta sin ID externo y PDF verificable del proveedor; preservar la separación regulatoria (sin referencias cruzadas AR/BR).
- **WebRTC / Cloudflare Calls:** Verificar credenciales TURN/SFU y restaurar los secretos de prueba (`DOCTOR_DEMO_EMAIL`, `DOCTOR_DEMO_PASSWORD`, `E2E_PATIENT_NAME`) en GitHub Actions para mantener monitoreo continuo de `Scheduled WebRTC E2E Tests`.

---

## 3. Lista de cierre para pasar de `NO-GO` a `GO` comercial

Ninguno de estos 4 bloqueos externos puede suplirse con CI local ni mocks:

| # | Bloqueo externo remanente | Evidencia mínima requerida | Responsable (DRI) | Estado |
| --- | --- | --- | --- | --- |
| 1 | Alinear `PUSH_DISPATCH_SECRET` con Vault en producción | Prueba `pg_net` con UUID inválido devuelve `HTTP 400` + recepción de oferta 30 s en Android en background | `@ecucondorSA` (Infra/Supabase) | **PENDIENTE** |
| 2 | Alta verificada del destino de pago de Jordan | Registro vía `upsert_commercial_partner_payout_destination` (BR Pix y/o AR CBU/Alias) + conciliación de 1 extracto real AR y 1 BR sin discrepancias | `@ecucondorSA` + Finanzas (por nominar) | **PENDIENTE** |
| 3 | E2E completo AR y BR (Web + Android físico `v1.2.47`) | Trazas sintéticas independientes por país: QR → preflight → pago TEST MLA/MLB → push FCM recibido → claim → videollamada SFU → documento final Farmalink/CUIR y Memed/ICP-Brasil → reembolso TEST pre-asignación | `@ecucondorSA` + QA/Clínica (por nominar) | **PENDIENTE** |
| 4 | Acta formal de habilitación + saneamiento de `staging` | Firma de responsables técnico, clínico, financiero y operativo + estrategia de reconstrucción de `staging` (`qqevyncgnanpmvauehys`) | `@ecucondorSA` + Dirección | **PENDIENTE** |

---

## 4. Criterio formal de cierre

- **Cierre de ingeniería (código + contratos + despliegue selectivo DB/Edge):** Cumplido al integrarse esta PR y aplicarse `20261202031500_jordan_ar_refunds_and_partner_payout_destinations.sql` en producción.
- **Cierre operativo/comercial (`GO`):** Permanecerá en **`NO-GO`** hasta completar y adjuntar la evidencia de los 4 puntos de la Sección 3.
