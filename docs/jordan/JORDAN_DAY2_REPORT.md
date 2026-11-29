# Jordan + Farmacia Express — Informe de implementación Día 2

**Corte:** 2026-11-28  
**Base:** PR #921 / HEAD `c360cda95a485d9eea1f7b052e85ecc22b108a46`  
**Alcance:** señal de presencia, matcher y capacidad; sin cambios de firma, pagos, intake o Android.

## Decisión aplicada

La regla de producto es:

- Heartbeat del servidor con antigüedad menor a 90 segundos; **o**
- destino FCM no vacío registrado en `profiles`.

La regla se aplica únicamente a la elegibilidad para emitir una nueva oferta. No equivale a entrega/recepción de push.

## Brecha corregida

El código previo estaba desalineado:

- `app_private.match_dispatch_doctors_without_switch(uuid)` ya no exigía heartbeat ni FCM tras la migración `20261117190000_duty_queue_independent_of_heartbeat.sql`.
- `public.get_country_on_duty_capacity(text)` exigía heartbeat menor a 90 segundos y no contaba médicos con FCM registrado, tras `20261120133008_restore_fresh_heartbeat_country_capacity_20261120.sql`.
- Dos tests SQL todavía afirmaban el contrato anterior: matcher sin señal de presencia y capacidad solo por heartbeat.

Esto permitía emitir ofertas a médicos que no tenían señal registrada y, a la vez, subestimaba la capacidad de médicos con FCM registrado.

## Implementación propuesta en esta rama

1. Nueva función interna `app_private.has_doctor_dispatch_presence(uuid)`: centraliza guardia activa Y (heartbeat <90s O token FCM no vacío).
2. Matcher: exige el helper compartido conservando autorización clínica, país, matrícula, tier, ocupación, oferta pendiente única, ranking y expiración individual de 30 segundos.
3. Capacidad país: utiliza el mismo helper; conserva país AR/BR, aprobación clínica, licencia, tier general, no ocupado y sin oferta pendiente. Sigue devolviendo solo un entero agregado.
4. Claim: no se vuelve a exigir heartbeat/FCM después de emitir la oferta. La aceptación exige oferta específica pendiente y vigente, médico activo/habilitado, guardia, jurisdicción, licencia, tier y no ocupado. Evita invalidar una oferta legítima por la caducidad de la telemetría entre envío y aceptación.
5. Pruebas: contratos SQL de helper/matcher/capacidad/claim y test conductual con médico sintético, señal ausente, FCM-only, y pérdida posterior del token antes de aceptar una oferta aún vigente.

## Límites técnicos que permanecen

- `profiles.fcm_token` no vacío prueba que hay un destino almacenado, no que Firebase lo haya validado recientemente ni que el dispositivo reciba el push. El envío se mantiene best-effort y se distingue de la aceptación.
- El trigger existente de despertar la cola escucha cambios en `doctor_duty_status`, no la actualización de `profiles.fcm_token`. El test invoca matcher tras registrar el token para verificar elegibilidad; el wake-up automático por alta/rotación FCM queda asignado al Día 3.
- Una señal registrada habilita elegibilidad, no asignación automática. Oferta, aceptación y asignación siguen siendo fases separadas.
- La ejecución de pruebas E2E externas FCM real permanece pendiente.

## Seguridad y límites

- Las pruebas usan datos sintéticos y `ROLLBACK` en DB local descartable.
- Ninguna migración se aplicó a Supabase producción o staging.
- No se modifican switches, tarifas, pagos, refunds, QR, Farmalink/CUIR, Memed/ICP-Brasil, reglas de firma, Android ni `versionCode`.
- No se habilita GO comercial.

## Criterio de cierre

**Estado: IMPLEMENTADO EN RAMA / PENDIENTE DE REPLAY CI, REVIEW Y MERGE.**  
No declarar Día 2 DONE hasta que el workflow `Migration Replay - Disposable Database Audit` y los demás checks requeridos terminen PASS sobre el HEAD de este PR y el cambio se integre en `main`.
