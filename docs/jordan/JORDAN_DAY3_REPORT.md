# Día 3 — Ciclo FCM, reactivación de cola y concurrencia

**Estado:** implementado en rama, pendiente de validación integral y revisión.  
**Rama:** `feat/jordan-day-3-fcm-concurrency-2026-11-28`  
**Base:** `main` SHA `8be8b8c6fb60cd5c3a0462deeba51e7d3379ac97` (Día 1 y Día 2 integrados primero).

## Objetivo

Cerrar la continuidad entre registro/rotación FCM, reactivación de la cola, clasificación de resultado de Firebase y exclusión mutua del médico durante selección y aceptación. Una señal FCM no equivale a entrega al dispositivo ni a aceptación médica.

## Cambios implementados

### 1. Reactivación automática de la cola por registro/rotación FCM

Nueva función `app_private.dispatch_waiting_patient_on_fcm_change()` con triggers separados:
- `trg_dispatch_on_profile_fcm_token_insert`
- `trg_dispatch_on_profile_fcm_token_change`

Reglas:
- Un token nuevo, no vacío, o una rotación real puede despertar una solicitud `searching` del mismo país.
- Token idéntico, vacío o eliminado no dispara una nueva búsqueda.
- Solo médico activo, aprobado, licenciado y en guardia explícita; no ocupado.
- Se consulta una solicitud pendiente del país del médico y se invoca el wrapper existente `public.match_dispatch_doctors`. No se duplica ranking, pago, país, especialidad/tier ni selección.
- La excepción de wake-up se captura como best-effort para que un fallo de despacho no revierta el registro de FCM.
- El timeout de la búsqueda del paciente permanece 15 minutos; la oferta individual permanece 30 segundos.

### 2. Clasificación de respuestas Firebase y limpieza segura de token

Nueva biblioteca `supabase/functions/_shared/fcm-result.ts`:
- `UNREGISTERED` => `token_invalid`, limpieza condicional del token.
- `INVALID_ARGUMENT` => solo limpia si el payload fue validado localmente y Firebase identifica un error FCM específico, sin violaciones de `google.rpc.BadRequest`.
- 429, 5xx, timeout/red, quota/unavailable/internal => error transitorio y conserva token.
- Credenciales, sender mismatch o payload inválido => error permanente/operativo y conserva token.
- 2xx => `accepted_by_fcm`; significa que Firebase aceptó el mensaje, no que el teléfono lo recibió o mostró.

La limpieza usa `UPDATE profiles ... WHERE user_id=? AND fcm_token=?`; si hubo una rotación durante el envío, no puede borrar el token nuevo. También restablece `device_platform`, de acuerdo con el contrato actual de Android.

La Edge Function `send-push-notification` devuelve estado clasificado, no el body bruto de Firebase. No registra tokens, payloads clínicos ni respuestas que puedan incluir credenciales.

### 3. Trazabilidad no clínica de intentos

Nueva tabla `public.dispatch_push_attempts`:
- una fila por ciclo de oferta (`offer_id` + `offer_offered_at`), para que la reutilización de una fila de oferta después de expirar no mezcle intentos;
- request, doctor, user y país;
- estado queued/provider outcome;
- HTTP status, código de error sanitizado y request ID de `pg_net`;
- `dispatch_push_attempt_id` enviado como correlación interna del mensaje y usado por la Edge Function para actualizar el intento exacto;
- timestamps de intento y finalización.

RLS habilitado, sin SELECT para anon/authenticated; servicio interno solamente. No guarda FCM token, documento/CPF, teléfono, síntomas ni cuerpo del mensaje. La aceptación del proveedor es distinta de entrega y aceptación clínica.

El helper de push crea el intento antes de encolar `pg_net`, evita enviar dos veces por el mismo ciclo de oferta (`offer_id` + `offered_at`) y completa el estado por `dispatch_push_attempt_id` cuando responde la Edge Function. La función de PostgreSQL retorna el ID HTTP de `pg_net`; ese ID por sí solo no acredita respuesta ni entrega.

### 4. Exclusión mutua de ofertas

- Índice único parcial `dispatch_offers_one_pending_per_doctor_uidx`: máximo una fila `pending` por médico.
- El matcher bloquea la fila candidata de `doctor_duty_status` con `FOR UPDATE OF dds SKIP LOCKED`, después del lock de solicitud y antes de insertar la oferta.
- Los pending vencidos se normalizan a `expired` antes de reutilizar el slot. Si la base contiene más de una oferta viva por médico, la migración falla explícitamente en lugar de elegir silenciosamente una.
- El TTL de 30 segundos no se modifica y la búsqueda local del paciente mantiene 15 minutos.

### 5. Claim común y atómico Web/Android

Nueva función interna `app_private.claim_pharmacy_dispatch_offer_atomic`, usada por:
- `public.claim_pharmacy_request_tier` (Android)
- `public.claim_dispatch_offer` (Web)

Orden de bloqueo:
1. solicitud objetivo;
2. fila de disponibilidad del médico;
3. oferta exacta.

El helper conserva la auto-recuperación de bloqueos anteriores y revalida guardia, aprobación clínica, país, licencia, tier, oferta vigente y no-ocupación. No vuelve a exigir heartbeat/FCM después de emitida una oferta individual válida. Aceptar crea o enlaza una sola llamada/invitación y actualiza asignación y ocupación dentro de la misma transacción. Si una etapa posterior falla, la excepción revierte la aceptación y los objetos parciales.

## Archivos principales

- `supabase/migrations/20261128210000_fcm_dispatch_wakeup_and_offer_concurrency.sql`
- `supabase/functions/_shared/fcm-result.ts`
- `supabase/functions/tests/fcm-result.test.ts`
- `supabase/functions/send-push-notification/index.ts`
- `supabase/tests/persistent_pharmacy_queue_behavior.sql`
- `supabase/tests/pharmacy_dispatch_fcm_presence.sql`
- `supabase/tests/pharmacy_dispatch_day3_lock_contract.sql`
- `scripts/db/test_dispatch_offer_concurrency.py`
- `.github/workflows/ci.yml`
- `.github/workflows/migration-replay-audit.yml`
- `docs/jordan/JORDAN_TEST_MATRIX.md` (JF-046 a JF-056)

## Pruebas previstas en CI

- Deno unit tests para UNREGISTERED, INVALID_ARGUMENT ambiguity, 429/5xx, credenciales, payload y limpieza frente a rotación concurrente.
- Replay completo de migraciones en Supabase local desechable.
- SQL behavior test que registra y rota FCM para despertar automáticamente cola AR, comprueba no duplicación, limpieza y claim sin presencia secundaria.
- SQL contract que valida trigger, ACL, tabla sin datos clínicos/tokens, índice único y orden de locks.
- Python test con dos sesiones independientes de `psql` sincronizadas por barrera para competir por el mismo médico y para aceptar simultáneamente una oferta; verifica una sola oferta, llamada e invitación. Está bloqueado explícitamente a `127.0.0.1:54322`; no puede ejecutarse contra staging o producción.

## Dependencias y límites

- Pruebas de clasificación usan cuerpos de respuesta sintéticos; E2E real requiere un dispositivo QA y proyecto Firebase de prueba.
- `accepted_by_fcm` no prueba entrega, visualización, lectura ni aceptación humana.
- No se tocó Android: `registerFcmToken()` y `clearFcmToken()` ya existían y su contrato se respetó.
- No se aplicó migración en Supabase remoto.
- No se alteraron switches, secretos, deployments ni datos.
- No se tocaron Farmalink/CUIR, Memed/ICP-Brasil, firma AR/BR ni `versionCode`.

## Acceptance

Día 3 no se declara DONE hasta que:
1. CI + replay pasen sobre el HEAD exacto del PR;
2. la prueba de sesiones paralelas demuestre un único slot de oferta y un único claim;
3. revisión técnica valide el plan de auto-recuperación y lock order;
4. el PR sea revisado e integrado;
5. se ejecute una prueba real de FCM en ambiente QA separado para confirmar provider acceptance, sin confundirla con recepción del teléfono.

**Estado actual: implementación en rama; aún no integrada ni aplicada a entornos remotos.**
