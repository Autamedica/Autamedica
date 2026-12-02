# Jordan + Farmacia Express — Criterios diarios de aceptación

**Corte:** 2026-11-29  
**Main al corte:** `d2cd3ef2b5d5bc0a904be115ea46b8014fc08f50`  
**Día 12:** contingencia y cierre del plan; no habilita GO por sí mismo.

## Distinción de estados

- **DONE:** alcance integrado en `main`, CI obligatoria PASS sobre el SHA integrado, migraciones verificadas en el entorno correspondiente, prueba funcional y controles de seguridad aprobados.
- **IMPLEMENTADO EN RAMA:** cambios y pruebas existentes en un PR/branch, pero todavía no integrados en `main`.
- **PARTIAL:** parte del criterio está demostrada, pero falta una o más pruebas funcionales o externas.
- **BLOCKED / NO-GO:** hay un prerrequisito técnico, operativo o externo que impide continuar o habilitar.
- **GO comercial:** decisión separada. Nunca se infiere de un build, un PR mergeable ni un replay local.

## Definition of Done para cada día

Un día se declara DONE solo cuando:
1. el código de alcance está integrado en `main` mediante PR revisado;
2. CI obligatoria terminó PASS sobre el SHA exacto integrado;
3. las migraciones aplicables están verificadas en el entorno de destino;
4. una prueba funcional demuestra el comportamiento corregido;
5. las regresiones AR/BR relevantes pasan por separado;
6. los controles de seguridad/RLS/ACL aplicables están verificados;
7. existe evidencia: run, artifacts, logs redactados, IDs sintéticos o evidencia PSP;
8. todo pendiente conserva responsable, severidad y condición de cierre.

No cuentan como DONE:
- PR abierto o mergeable;
- código presente sin prueba;
- migración creada pero no aplicada/verificada en el entorno de destino;
- mock como sustituto de proveedor real;
- deploy exitoso de un SHA distinto del revisado;
- pago aprobado por override manual como si fuera evidencia PSP;
- documento DEMO o borrador como documento final firmado;
- tarea programada sin ejecución y evidencia.

## Estado de integración de los días 1–8

| Día | Alcance | Estado al corte | Evidencia / pendiente |
|---|---|---|---|
| 1 | Auditoría, baseline, inventario, matriz de pruebas, QA y riesgos | OPEN / base aceptada para continuar | Se conservan los siete entregables de auditoría. El estado OPEN no habilita operación comercial. |
| 2 | Predicado de presencia común: heartbeat vigente o FCM registrado, manteniendo país, licencia, aprobación, tier, ocupación y oferta pendiente | Integrado en `main` | PR #922 integrado. La migración `20261128170000` todavía no estaba aplicada en producción al último control. |
| 3 | Wake-up FCM, clasificación Firebase, limpieza segura de token, auditoría de intentos, exclusión de oferta duplicada y claim atómico | Integrado en `main` | PR #924 squash, commit `37d50ab2d00a9193a9df3fdf96e20bc70ec5e161`. PR Validation, Security, Quality Gates, Migration Replay, recovery drill y CI PASS. No prueba entrega FCM real al dispositivo. |
| 4 | QR opaco, individual y revocable por acrílico; atribución server-side; preflight QR y acceso directo | INTEGRADO EN `main` | PR #934 squash integrado en `d2cd3ef2b5d5bc0a904be115ea46b8014fc08f50`. CI completo, Lighthouse, E2E crítico, Migration Replay, Security, Quality Gates, PR Validation y gobernanza PASS. El preflight es una fotografía de capacidad, no reserva un médico. |
| 5 | Ledger canónico, evidencia PSP y primera adquisición por país + CPF/DNI + teléfono normalizados | IMPLEMENTADO EN RAMA / VALIDACIÓN EN CURSO | PR #935, HEAD `fb57fb3178ab3eefd0ea4316ac566f47f3740d0d`, base `main` `d2cd3ef2...`. PR Validation, gobernanza, Security y Migration Replay PASS; CI, E2E y Quality Gates aún en ejecución. Migración fuente corregida para retirar un bloque SQL duplicado; test negativo ajustado para comprobar SQLSTATE 23514 y permanencia en `pending`. Siguen pendientes evidencia PSP real y conciliación externa. |
| 6 | Reembolsos idempotentes, elegibilidad antes de asignación/llamada, intentos y separación de refund/chargeback | REENCADENADO / VALIDACIÓN PENDIENTE | PR #936, HEAD `715f2ac48f15ab8d7556bdafc1460813756eee67`, sobre D5 `fb57fb3178ab3eefd0ea4316ac566f47f3740d0d`. Su replay previo se ejecutó sobre la migración D5 defectuosa y no acredita el HEAD actual; falta replay/CI actual, pruebas TEST MLA/MLB y readback PSP real. |
| 7 | Conciliación por fuente, lote, movimiento, obligación y beneficiario en AR/BR | REENCADENADO / BLOQUEO FINANCIERO EXPLÍCITO | PR #938, HEAD `e6cc65bb249251352da2035d0e4db2bf0e22e13b`, sobre D6 `715f2ac48f15ab8d7556bdafc1460813756eee67`. La migración exige atestación por cada lote que contribuye a una obligación; honorarios médicos requieren coincidencia de `beneficiary_reference` con Pix/CBU/alias. La comisión Jordan queda `observed` hasta registrar y verificar el destino de pago del socio; ese dato no existe actualmente en `commercial_referral_partners`. El replay previo falló sobre la cadena D5 defectuosa y debe repetirse sobre el HEAD actual. No hay cierre financiero real sin extractos AR/BR y evidencia de fuente. |
| 8 | Rate limit distribuido, HMAC de identificadores, recuperación segura y aislamiento AR/BR | REENCADENADO / VALIDACIÓN PENDIENTE | PR #937, HEAD `ab968ef5867b76dca4beee53e3bede502cafe30e`, sobre D7 `e6cc65bb249251352da2035d0e4db2bf0e22e13b`. El bucket de identidad incluye país, documento y teléfono; AR/BR no comparten bloqueos. Replay previo sobre la cadena anterior no acredita el HEAD actual; falta repetirlo y completar CI, además de validar la frontera Cloudflare/IP en producción. |

D3 (#924) y D4 (#934) están integrados en `main`. D5–D8 permanecen en la secuencia `D5 → D6 → D7 → D8`; los PR #935–#937/#938 no se consideran DONE hasta pasar sus controles sobre los HEAD actuales e integrarse en `main` en ese orden.

## Días 9–12: aceptación clínica y habilitación

| Día | Criterio | Estado al corte |
|---|---|---|
| 9 | E2E Web separado para AR y BR: pago PSP TEST, despacho, claim, llamada/SFU, documento final y entrega | BLOCKED hasta integrar D3–D8 y acreditar los proveedores/ambientes TEST. La especificación de gate está en PR #932 integrado; no equivale a prueba ejecutada. |
| 10 | E2E Android separado para AR y BR, incluida recuperación/restauración y paridad con Web | PARTIAL. La auditoría de regresión registró 184 archivos/1.481 tests PASS sobre SHA `8be8b8c6fb60cd5c3a0462deeba51e7d3379ac97`, además de build/deploy y smoke básico de ese SHA. Eso no acredita E2E clínico Android real ni firma final AR/BR. |
| 11 | Habilitación controlada con aprobación técnica, clínica, financiera y operativa | NO-GO. Los cuatro switches globales estaban encendidos antes de esta revisión; no se modificaron. No hay autorización para habilitación comercial. |
| 12 | Resolver contingencias, repetir evidencia crítica y emitir cierre formal del plan | PENDIENTE. No se usa para omitir gates ni para prorrogar indefinidamente bloqueos sin responsable y condición de cierre. |

## Hallazgos de producción que mantienen el NO-GO

Último control de solo lectura sobre Supabase Production (`qxjjrpksmwwrmubhvjew`):
- la migración `20261128170000` no figuraba aplicada;
- `app_private.has_doctor_dispatch_presence(uuid)` no existía;
- `get_country_on_duty_capacity('AR') = 0` y `get_country_on_duty_capacity('BR') = 0`;
- los switches globales de dispatch, pagos de Farmacia Express, pagos QR Jordan y PIX/MP ya estaban en `true`; no fueron modificados.

No se ejecutaron migraciones remotas, pagos, reembolsos, transferencias ni pruebas sintéticas en producción durante esta absorción. Los resultados locales de Migration Replay no prueban despliegue ni estado productivo.

## Límites de ejecución

- No cambiar Farmalink/CUIR, Memed/VIDaaS/SNCR/ICP-Brasil ni reglas de firma AR/BR.
- No modificar Android `apps/android/` ni `versionCode`.
- No cambiar switches, secretos, credenciales o datos productivos sin autorización específica.
- Mantener separación de jurisdicciones: AR/MLA/ARS y BR/MLB/BRL; CPF no se consulta como DNI ni viceversa.
- No declarar GO comercial sin E2E completo AR y BR, documento final válido en cada país y conciliación financiera real por moneda.

## Resultado al corte

**Días 1–3:** base de auditoría y código de presencia/FCM integrado en `main`.  
**Día 4:** integrado en `main` por PR #934; CI/Lighthouse y E2E PASS.  
**Días 5–8:** ramas reencadenadas; D5 ya pasa Migration Replay y completa CI/E2E/Quality Gates; D6–D8 deben revalidar después de la corrección de D5. Ninguna rama fue desplegada ni aplicada a producción.  
**Días 9–10:** E2E clínico Web/Android AR/BR no acreditado.  
**Día 11:** NO-GO. **Día 12:** contingencia y cierre, pendiente.

**GO comercial = NO-GO** hasta superar los gates clínicos y financieros AR/BR.

---

## Actualización consolidada — 2026-12-02

- **Días 1–8 (código + DB/Edge producción):** Todos los PRs D1–D8 (`#921`, `#922`, `#924`, `#934`, `#935`, `#942`, `#938`, `#937`) y follow-ups (`#944`, `#945`, `#946`) están integrados en `main` y desplegados selectivamente en Supabase Producción (runs `46799152391`–`46799623529`). La extensión binacional agrega reembolsos AR/MLA (`argentina-broker.ts` `refund_payment`) y destinos verificados de pago de partners (`commercial_referral_partner_payout_destinations`) mediante `20261202031500`.
- **Día 12:** Runbook de contingencias, rollback y matriz de cierre publicados en `docs/jordan/JORDAN_DAY12_CONTINGENCY_AND_CLOSURE.md`.
- **Gate comercial (Día 11):** Continúa en **`NO-GO`** hasta alinear `PUSH_DISPATCH_SECRET` con Vault, registrar el destino real de Jordan, completar E2E reales AR/BR (Web + Android físico `v1.2.47`) y conciliar extractos reales por país.