# Jordan + Farmacia Express — Día 11: habilitación controlada

**Fecha de corte:** 2026-11-29  
**SHA evaluado:** `8be8b8c6fb60cd5c3a0462deeba51e7d3379ac97`  
**Dependencia:** Día 10 — regresiones y aceptación integral.

## 1. Decisión

<NO-GO> **HABILITACIÓN COMERCIAL NO AUTORIZADA.**

El Día 11 se ejecutó como gate de habilitación controlada: se consultó la configuración operativa real, se verificó el despliegue y se contrastaron las condiciones técnicas contra producción. No se activó ni desactivó ningún switch, no se aplicó ninguna migración y no se inició ningún cobro, despacho, videollamada o documento sintético.

La decisión no es discrecional: las condiciones obligatorias de salida no están satisfechas.

## 2. Estado operativo observado

Lectura SQL directa y de solo lectura en producción `qxjjrpksmwwrmubhvjew`:

| Switch global | Valor observado |
|---|---:|
| `dispatch_engine_enabled` | true |
| `pharmacy_express_payments_enabled` | true |
| `jordan_qr_payments_enabled` | true |
| `global_pix_mp_payments_enabled` | true |

Los cuatro switches ya estaban encendidos. La marca temporal de actualización de la fila global era `2026-11-14T04:45:26.612471Z`.

**Riesgo:** hay exposición operativa configurada antes de que la evidencia E2E de ambos países satisfaga el gate de lanzamiento. Esta auditoría no afirma que haya ocurrido un cobro indebido ni una consulta fallida; afirma que la configuración permite el flujo y que su seguridad funcional integral no está demostrada.

## 3. Condiciones de habilitación

| Condición obligatoria | Estado | Evidencia |
|---|---|---|
| CI requerido sobre SHA revisado | PASS | Run 46210154374 |
| Build/deploy del SHA revisado | PASS | Run 46210154340 |
| Smoke básico productivo | PASS | Run 46210154340 |
| Migraciones DB del SHA desplegado | BLOCKED | Job DB Migrations SKIPPED; helper Día 2 ausente en producción |
| Capacidad médica operativa | BLOCKED | Capacidad general elegible BR=0 y AR=0 |
| Android físico | NOT PROVEN | No hay artefacto de aceptación física en este corte |
| PSP TEST MLA/MLB y refund | NOT PROVEN | Sin trazas de proveedor adjuntas |
| FCM real | NOT PROVEN | Sin entrega/recepción verificable |
| SFU E2E | NOT PROVEN | Sin sesión de prueba verificable |
| Documento final Farmalink/CUIR AR | NOT PROVEN | Sin artefacto final y verificación |
| Documento final Memed/ICP-Brasil BR | NOT PROVEN | Sin artefacto final y verificación |
| Conciliación financiera AR/BR | NOT PROVEN | Sin ledger conciliado contra PSP |

Un job CI exitoso, una migración presente en Git, un token FCM registrado, un borrador/PDF DEMO o un override manual no sustituyen estas evidencias.

## 4. Procedimiento de habilitación controlada — preparado, no ejecutado

La activación solo podrá abrirse cuando todas las condiciones anteriores estén PASS sobre un mismo candidato de release.

Secuencia obligatoria:

1. **Preflight:** fijar SHA de release; verificar CI, replay de migraciones, RLS/ACL, secretos y despliegues coincidentes.
2. **Aislamiento:** confirmar cuentas TEST de MLA/MLB, FCM y SFU; usar exclusivamente identidades sintéticas en entornos no productivos.
3. **Aceptación AR:** QR/intake → pago TEST → despacho/aceptación → SFU → documento final Farmalink/CUIR → verificación → conciliación.
4. **Aceptación BR:** mismo recorrido independiente con MLB, Memed/ICP-Brasil y firma verificable.
5. **Finanzas:** conciliar cobro, fee médico, comisión, refund/reverso y estado final del proveedor por ID de operación.
6. **Go/No-Go:** acta firmada por responsables técnico, clínico, financiero y operativo; registrar límites de exposición, monitoreo, umbral de abortar y responsables de guardia.
7. **Canary controlado:** solo después de GO formal, habilitar el alcance mínimo aprobado desde el panel Admin, verificar métricas y detener ante cualquier discrepancia.
8. **Rollback:** conservar snapshot previo de switches y release; definir el responsable que puede detener intake/cobro/despacho; revertir únicamente mediante controles administrativos y procedimiento aprobado, sin alterar datos financieros ni borrar trazas.

No se ejecutan los pasos 3–8 mientras persista cualquier condición BLOCKED o NOT PROVEN. El rollback no se considera probado por el hecho de que exista un workflow cuyo job terminó SKIPPED.

## 5. Acciones bloqueantes asignadas

| Prioridad | Acción | Evidencia necesaria |
|---|---|---|
| P0 | Resolver migración Día 2 en DB de destino | Aplicación aprobada, replay y helper presente; matcher/capacity coherentes |
| P0 | Recuperar capacidad médica elegible | Al menos un médico aprobado y disponible por país para E2E TEST; no usar capacidad cero como GO |
| P0 | E2E AR y BR completos | Request IDs, PSP IDs, offer/claim, SFU y artefacto documental verificable |
| P0 | Conciliación AR/BR | Ledger y read-back del PSP, incluyendo refunds |
| P1 | Android físico | Evidencia de recuperación, pago y navegación por país |
| P1 | Formalizar responsables y guardia | Acta, responsable técnico/clínico/financiero/operativo y rollback autorizado |

## 6. Restricciones preservadas

- No se cambian switches productivos en este gate.
- No se aplican migraciones a producción desde esta tarea.
- No se ejecutan cobros ni documentos sintéticos contra producción.
- No se modifican Farmalink/CUIR, Memed/ICP-Brasil ni reglas de firma.
- No se modifica Android ni `versionCode`.
- No se interpreta un resultado de CI o smoke como autorización comercial.

## 7. Resultado del Día 11

**Día 11 = GATE EJECUTADO / GO BLOQUEADO.**

La preparación de habilitación y su criterio de rollback quedan documentados. La activación comercial no se ejecuta porque producción no tiene aplicada la migración de presencia del candidato, la capacidad reportada es cero en ambos países y faltan E2E clínicos/financieros verificables.

El Día 12 queda reservado para contingencias y resolución de bloqueos, no para saltarse el gate.

