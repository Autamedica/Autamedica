# Jordan + Farmacia Express — Criterios diarios de aceptación

**Corte:** 2026-11-29  
**Main al corte:** `a4b2eb4cd4a24cbb97fc057eae66fc3c2e86b9f4`  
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
| 4 | QR opaco, individual y revocable por acrílico; atribución server-side; preflight QR y acceso directo | IMPLEMENTADO EN RAMA | PR #934, HEAD `0a8c1380e24e3d57660b5ef52c7abe8c907de343`. E2E crítico, Migration Replay, Security, Quality Gates, PR Validation y gobernanza PASS. Build general completó typecheck, Astro check, paquetes y build web; Lighthouse seguía en ejecución al corte. El preflight es una fotografía de capacidad, no reserva un médico. |
| 5 | Ledger de doble partida, evidencia PSP y primera adquisición por país + CPF/DNI + teléfono normalizados | IMPLEMENTADO EN RAMA | PR #935, HEAD `85e79dc2e7821b9cc9b4c2d2160cf2d0d6ab80ef`. PR Validation, gobernanza y Migration Replay PASS. Pendientes CI completo con destino `main`, evidencia PSP real y conciliación externa. |
| 6 | Reembolsos idempotentes, elegibilidad antes de asignación/llamada, intentos y separación de refund/chargeback | IMPLEMENTADO EN RAMA | PR #936, HEAD `a030589dfaae55bb7127036cf5b9e0bd51e753bd`. PR Validation, gobernanza y Migration Replay PASS. Pendientes CI completo con destino `main`, cuentas TEST MLA/MLB y readback PSP real. |
| 7 | Conciliación por fuente, lote, movimiento, obligación y beneficiario en AR/BR | IMPLEMENTADO EN RAMA CON BLOQUEO FINANCIERO EXPLÍCITO | PR #938, HEAD `89ed6ad06af3360ba54e3cd6fef87955f1135e97`. PR Validation, gobernanza y Migration Replay PASS. Cada lote que contribuye a una obligación exige su propia atestación. Honorarios médicos requieren coincidencia de `beneficiary_reference` con Pix/CBU/alias registrado. La comisión Jordan queda `observed` hasta registrar y verificar el destino de pago del socio; ese dato no existe actualmente en `commercial_referral_partners`. No hay cierre financiero real sin extractos AR/BR y evidencia de fuente. |
| 8 | Rate limit distribuido, HMAC de identificadores, recuperación segura y aislamiento AR/BR | IMPLEMENTADO EN RAMA | PR #937, HEAD `f67201e64c82ebf08fbbb6d589d0857d3249edf1`. PR Validation, gobernanza y Migration Replay PASS. El bucket de identidad incluye país, documento y teléfono; AR/BR no comparten bloqueos. Pendiente CI completo con destino `main` y validar la frontera Cloudflare/IP en producción. |

Las ramas D4–D8 están encadenadas sin colisiones: D4 → D5 → D6 → D7 → D8. Los PR #935–#937/#938 siguen siendo implementación en rama; sus controles individuales PASS no sustituyen la integración y CI completo sobre `main`.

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
**Día 4:** código rebasado sobre el `main` vigente; falta terminar Lighthouse/CI para integrar.  
**Días 5–8:** ramas lineales con PR Validation, gobernanza y Migration Replay PASS; falta integrarlas individualmente y ejecutar CI completo sobre `main`.  
**Días 9–10:** E2E clínico Web/Android AR/BR no acreditado.  
**Día 11:** NO-GO. **Día 12:** contingencia y cierre, pendiente.

**GO comercial = NO-GO** hasta superar los gates clínicos y financieros AR/BR.