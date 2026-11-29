# Jordan + Farmacia Express — Criterios diarios de aceptación

**Corte:** 2026-11-28  
**Día 1:** **OPEN / READY FOR DAY 2**  
**Alcance congelado del Día 1:** auditoría, inventario, pruebas y documentación. No incluye cambios funcionales, migraciones ni cambios en producción.

## Distinción de estados

- **OPEN:** el día tiene línea base verificable, riesgos clasificados, entorno de prueba elegido, evidencia mínima y responsables; se puede iniciar el siguiente día del plan.
- **DONE:** se completó la aceptación técnica íntegra definida para ese día.
- **GO comercial:** decisión separada. El Día 1 OPEN no habilita pagos, despacho ni lanzamiento comercial.

## Definition of Done para cada día

Un día se declara DONE solo cuando:
1. el código de alcance está integrado en `main` mediante PR revisado;
2. CI obligatoria terminó PASS sobre el SHA integrado;
3. migraciones aplicables están verificadas en entorno de destino;
4. prueba funcional demuestra el comportamiento corregido;
5. regresiones AR/BR relevantes pasan por separado;
6. controles de seguridad/RLS/ACL aplicables están verificados;
7. evidencia adjunta: run, artifact, logs redacted, IDs sintéticos o PSP;
8. todo pendiente tiene dueño, severidad y bloqueo/fecha objetivo.

No cuentan como DONE:
- PR abierto o mergeable.
- Código presente sin test.
- Migración creada pero no aplicada/verificada.
- Test mock como sustituto de proveedor real.
- Deploy exitoso de un SHA distinto del revisado.
- Pago aprobado por override manual como si fuera PSP.
- Documento DEMO o borrador como documento final firmado.
- Tarea programada sin ejecución y evidencia.

## Gate de apertura del Día 1

El Día 1 se abre cuando los hallazgos están auditados, documentados, asignados y ordenados por día. No exige implementar durante el Día 1 las correcciones funcionales que el plan reserva para los días 2–9.

| Criterio | Evidencia | Resultado |
|---|---|---|
| Siete entregables del Día 1 | Reglas, baseline, inventario, matriz, QA, acceptance y riesgos en `docs/jordan/` | PASS |
| SHA y divergencia de despliegue | `main` = `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`; Web/Doctors production = `f6c176b34da4fcd346e34e4788d6589218286141`; diferencia documentada (3 commits) | PASS — divergencia registrada, no corregida ni desplegada |
| QA aislado alternativo | CI run `46201781541` sobre el SHA exacto de `main`: migraciones replay, RLS, backup descartable, tests, build y CI completos SUCCESS | PASS para SQL/contratos; no sustituye pruebas de proveedor |
| RPC SECURITY DEFINER / ACL | Cuatro funciones de la superficie revisada contrastadas con permisos, consumidores y contratos; excepciones intencionales registradas | PASS — revisión acotada; sin revocaciones a ciegas |
| Predicado matcher/capacity/claim | Inconsistencia y contrato de producto registrados para los días 2–3 | PASS de auditoría; corrección funcional en revisión del Día 2 |
| Preflight QR/directa | Omisión del preflight en intake directo registrada para Día 4 | PASS de auditoría; corrección pendiente Día 4 |
| Reembolso AR | Estrategia de proveedor documentada con idempotencia y reconciliación; prueba MLA TEST pendiente del Día 6 | PASS de diseño; no probado |
| Recuperación Web | Respuesta genérica anti-enumeración verificada en código; rate limit explícito ausente y asignado al Día 8 | PASS de auditoría; corrección pendiente Día 8 |
| Responsable | DRI del plan asignado a `@ecucondorSA`; dependencias externas y pruebas exigidas registradas | PASS |

## Días de implementación

| Día | Trabajo | Criterio de salida | Responsable DRI |
|---|---|---|---|
| 2 | Unificar señal de presencia: heartbeat vigente (<90s) O destino FCM registrado no vacío; usar predicado común en matcher y capacidad sin perder autorización clínica, país, licencia, tier, ocupación y exclusión de oferta pendiente. La aceptación conserva validación de oferta individual vigente y sus guards propios | Replay de migraciones + pruebas SQL positivas/negativas de las dos señales y de ausencia de ambas; tests de claim confirman que no se exige renovar presencia después de emitir una oferta válida | `@ecucondorSA` |
| 3 | Cerrar el ciclo de presencia: wake-up/reintento cuando se registra o rota FCM, errores de entrega/invalidación de token, concurrencia de claim y una sola oferta activa por médico | Tests de evento FCM, push provider, expiración/rotación y claim concurrente; evidencia separada de intento, aceptación y asignación | `@ecucondorSA` |
| 4 | Registrar un QR opaco (token aleatorio de 256 bits, solo SHA-256 persistido), único y revocable por acrílico; resolverlo en servidor; vincular solicitud y pago al mismo QR ID; mantener acceso directo sin atribución y sin confiar en pharmacyId del cliente; aplicar preflight server-side antes de crear solicitud y checkout en ambos caminos | Dos acrílicos de una farmacia producen atribuciones separadas; QR desconocido/revocado se rechaza; acceso directo funciona sin atribución; capacidad cero no crea solicitud ni checkout; checkout revalida capacidad | `@ecucondorSA` |
| 5 | Brasil/Jordan: webhook y readback MLB, estados PSP independientes, historial append-only, ledger, idempotencia y revisión por anomalías; distribución 79/40/10 por tarifa activa | Replay SQL + pruebas JF-063–JF-088; ninguna aprobación manual ni pago tardío activa asignación; honorario/comisión generados separados de su liquidación | `@ecucondorSA`; depende de Días 3–4 integrados y cuenta MLB TEST |
| 6 | Reembolsos, cancelaciones, contracargos y reversos AR/BR; idempotencia del reembolso y de la reversión de comisión | PSP refund ID + payment ID original; no borrar el asiento original; replay de reintentos y contracargos | `@ecucondorSA`; depende de cuentas TEST MLA/MLB |
| 7 | Conciliación financiera independiente AR/BR: cobros de pacientes, comisiones, honorarios, devoluciones/reversiones, fondos pendientes y liquidaciones efectivas | Extracto/API PSP + extracto bancario + ledger local; conciliación por IDs y monto/moneda; `settled` solo con evidencia de movimiento efectivo | `@ecucondorSA`; requiere proveedores, cuentas, formatos y responsables confirmados |
| 8 | Rate limit distribuido, controles anti-abuso y recuperación segura Web/Android | Tests positivos, negativos, concurrencia, expiración, revocación y abuso | `@ecucondorSA` |
| 9–10 | E2E clínico AR y BR, videollamada y documento final firmado/verificable | Referencia de proveedor, artefacto final y resultado de verificación | `@ecucondorSA`; depende de FCM, SFU, Farmalink/CUIR y Memed/ICP-Brasil |

## Límites de ejecución

- Staging no se declara reparado ni espejo de producción. Se usa CI local aislado para replay y contratos; no se hacen pruebas de proveedor en staging divergente.
- No se cambian switches productivos ni se ejecutan pagos, ofertas, llamadas o documentos sintéticos contra producción.
- No se modifican Farmalink/CUIR, Memed/ICP-Brasil, reglas de firma ni `versionCode`.
- El Día 2 se informa como **IMPLEMENTADO / PENDIENTE DE CI, REVIEW E INTEGRACIÓN** hasta satisfacer el DoD. Un PR abierto no es DONE.
- El token FCM almacenado no prueba que Firebase lo considere vigente ni que el dispositivo reciba el push. Esas evidencias pertenecen al Día 3 / E2E posterior.
- No declarar GO comercial con el cierre documental o la aceptación de un médico; siguen pendientes pagos, SFU, documento final y conciliación por país.

## Resultado al corte

**DÍA 1 = OPEN / READY FOR DAY 2.**  
El Día 1 sigue sin declararse DONE mientras el PR #921 esté abierto. El Día 2 tiene una corrección funcional preparada en rama/PR separado; su estado dependerá del replay/CI, revisión e integración. **GO comercial continúa NO-GO** hasta acreditar E2E AR y BR.

## Actualización de seguimiento — Día 5 (2026-11-29)

**Estado:** IMPLEMENTACIÓN EN RAMA / PENDIENTE DE CI, REVIEW E INTEGRACIÓN.

- Rama: `feat/jordan-day-5-financial-ledger-2026-11-29`.
- Base: rama Día 4 `feat/jordan-day-4-acrylic-qr-capacity-2026-11-28`.
- El Día 3 todavía no está integrado en esta base. No integrar Día 5 en `main` hasta cerrar Días 3 y 4 en orden.
- El cambio no aplica migraciones remotas, no modifica switches ni credenciales y no habilita pagos productivos.
- Las devoluciones/chargebacks quedan en `under_review` para el Día 6; no se implementa el desembolso ni la reversión de comisiones en el Día 5.


## Alcance confirmado — Día 7: Comisiones y liquidaciones

**Objetivo:** cerrar conciliación financiera; no volver a implementar pagos ni reembolsos de los Días 5 y 6.

Conciliar por separado cobros confirmados al paciente, comisiones de socio/farmacia, honorarios médicos, devoluciones/reversiones, importes efectivamente liquidados y fondos pendientes. La referencia manual o el estado local `paid` no prueban liquidación.

**Dependencias:** Día 5 aporta libro/eventos/comisiones/honorarios; Día 6 aporta refunds/reversos/chargebacks/idempotencia; Día 7 cruza esos registros con los extractos y los movimientos reales.

**Motor implementado en rama:** manifiestos SHA-256, movimientos externos append-only, asignaciones locales y vista derivada `pending/observed/reconciled/settled`, con API admin y contratos de seguridad. **Pendiente para cierre operativo:** extractos reales MLA/MLB y bancarios, cuentas origen/destino, parsers específicos, datos de refund parcial emitidos por Día 6, responsables y pruebas independientes AR/BR.

**Cierre:** el motor técnico permite registrar y asignar evidencia; el cierre financiero operativo exige importar extractos reales y conciliar cada país por separado. Refunds/chargebacks parciales siguen dependiendo de las entidades e importes del Día 6. El GO comercial permanece NO-GO hasta acreditar conciliación AR y BR.
