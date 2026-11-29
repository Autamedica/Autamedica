# Jordan + Farmacia Express — Informe de implementación Día 10: regresiones

**Fecha de corte:** 2026-11-29  
**Rama base:** `main`  
**SHA evaluado:** `8be8b8c6fb60cd5c3a0462deeba51e7d3379ac97`  
**Workflow CI:** [46210154374](https://github.com/Autamedica/Autamedica/actions/runs/46210154374)  
**Workflow release/deploy:** [46210154340](https://github.com/Autamedica/Autamedica/actions/runs/46210154340)

## 1. Resultado ejecutivo

**DÍA 10: PARTIAL — regresión automatizada de código aprobada; aceptación integral AR/BR NO aprobada.**

No se declara DONE. La suite de Web ejecutó 184 archivos y 1.481 tests, todos PASS. Los jobs Build, Database & RLS, SEO Contract, Clinical Edge RX (Deno), Lint, Tests y CI terminaron SUCCESS en el SHA evaluado.

El workflow de release desplegó el SHA exacto `8be8b8c6fb60cd5c3a0462deeba51e7d3379ac97`; el smoke test productivo terminó SUCCESS. Esto acredita build, publicación y salud básica de superficies, no el circuito clínico/financiero Jordan completo.

## 2. Evidencia ejecutada

| Área | Evidencia | Resultado |
|---|---|---|
| Web unit/integration suite | 184 archivos / 1.481 tests en job Tests | PASS |
| Build | Job Build del CI | PASS |
| SQL replay / RLS | Job Database & RLS | PASS en DB local descartable |
| Clinical Edge RX | Job Deno | PASS |
| Lint | Job Lint | PASS |
| SEO Contract | Job SEO Contract | PASS |
| CI agregado | Job CI | PASS |
| Deploy | Workflow release finaliza SHA `8be8b8c6...` | PASS |
| Smoke productivo | CDN, homepage, assets, API health, auth negativa, roles y dominios | PASS |
| Rollback workflow | Job Rollback | SKIPPED; no hubo fallo que exigiera rollback |

Los logs del job Tests muestran expresamente los tests Jordan de elegibilidad de comisión, QR attribution, guest queue recovery y autorización push entre los casos aprobados. La suite completa no equivale a 1.481 pruebas específicas de Jordan.

## 3. Lectura directa de producción — solo SELECT

Proyecto Supabase producción `qxjjrpksmwwrmubhvjew`, región `sa-east-1`, estado `ACTIVE_HEALTHY`.

| Control | Resultado observado |
|---|---|
| Migraciones registradas | 387 |
| Última migración | `20261128150000` |
| Migración Día 2 `20261128170000` | NO aplicada |
| Tabla `dispatch_offers` | Existe |
| Función `get_country_on_duty_capacity(text)` | Existe |
| Helper `app_private.has_doctor_dispatch_presence(uuid)` | NO existe |
| Capacidad general elegible BR | 0 |
| Capacidad general elegible AR | 0 |

La migración de Día 2 está en `main`, pero el workflow de release reportó el job **DB Migrations = SKIPPED**. Por eso no se debe interpretar el deploy web exitoso como migración de producción.

Los cuatro switches globales observados siguen en `true`: despacho, Farmacia Express, Jordan QR y PIX/MercadoPago. La lectura no modificó ningún switch.

## 4. Cobertura no acreditada

No existe evidencia de ejecución en este corte para:

- Android en dispositivo físico: instalación, proceso muerto, restauración, permisos y navegación real.
- PSP TEST MLA y MLB: cobro, webhook, consulta de read-back, pago tardío, refund total/parcial y reintento idempotente.
- FCM real: entrega/no entrega, token inválido/rotado y aceptación autenticada de oferta.
- Videollamada real Cloudflare Calls/SFU, reconexión y cierre.
- Documento clínico final AR de Farmalink/CUIR con verificación de firma.
- Documento clínico final BR de Memed/ICP-Brasil con verificación de firma.
- Conciliación integral de PSP, honorarios, comisiones y reembolsos por país.

El smoke productivo solo valida disponibilidad HTTP y controles básicos. No genera pacientes, cobros, ofertas, llamadas ni documentos clínicos sintéticos.

## 5. Defectos/bloqueos de salida

1. **P0 operativo:** producción no tiene aplicada la migración de presencia Día 2 que sí está integrada en main. El helper no existe y ambas capacidades devuelven cero.
2. **P0 de lanzamiento:** no hay E2E real AR y BR con documento final verificable y conciliación financiera.
3. **P1:** Android físico no está cubierto por los jobs de este run.
4. **P1:** PSP TEST, FCM y SFU externos no están acreditados.

## 6. Decisión del Día 10

- Regresión automatizada del SHA: PASS.
- Regresión integral del producto Jordan: BLOCKED / NOT PROVEN.
- Día 10: **PARTIAL**, no DONE.
- No aplicar migraciones ni ejecutar pruebas sintéticas en producción como parte de este informe.
- No tocar Farmalink/CUIR, Memed/ICP-Brasil, reglas de firma ni `apps/android/` o `versionCode`.

## 7. Condiciones para reabrir aceptación

1. Revisar y aplicar la migración `20261128170000` mediante release de DB aprobado, con backup, replay y verificación posterior.
2. Ejecutar regresiones de capacidad/matcher en entorno aislado y demostrar elegibilidad consistente AR/BR.
3. Ejecutar Android físico y E2E con cuentas TEST autorizadas de PSP, FCM y SFU.
4. Obtener documento final de cada proveedor y verificar firma/artefacto.
5. Conciliar pagos, honorarios, comisiones y refunds por identificadores de operación.
6. Adjuntar evidencia por país y repetir el gate sobre un único SHA revisado y desplegado.

**Conclusión:** el código pasa CI y el deploy básico está saludable. Producción no está alineada con la migración de presencia de main y no existe prueba E2E integral. No habilita GO comercial.
