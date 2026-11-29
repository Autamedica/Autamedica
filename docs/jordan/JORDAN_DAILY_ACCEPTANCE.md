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
| Reembolso AR | No se cambia el broker MLA en el Día 6 actual; exige autorización independiente y PR separada para ejecutar refunds AR | BLOCKED por límite de alcance; no llamar al broker |
| Recuperación Web | Respuesta genérica anti-enumeración verificada en código; rate limit explícito ausente y asignado al Día 8 | PASS de auditoría; corrección pendiente Día 8 |
| Responsable | DRI del plan asignado a `@ecucondorSA`; dependencias externas y pruebas exigidas registradas | PASS |

## Días de implementación

| Día | Trabajo | Criterio de salida | Responsable DRI |
|---|---|---|---|
| 2 | Unificar señal de presencia: heartbeat vigente (<90s) O destino FCM registrado no vacío; usar predicado común en matcher y capacidad sin perder autorización clínica, país, licencia, tier, ocupación y exclusión de oferta pendiente. La aceptación conserva validación de oferta individual vigente y sus guards propios | Replay de migraciones + pruebas SQL positivas/negativas de las dos señales y de ausencia de ambas; tests de claim confirman que no se exige renovar presencia después de emitir una oferta válida | `@ecucondorSA` |
| 3 | Activar el matcher al registrar/rotar FCM; clasificar resultados Firebase y limpiar tokens solo con evidencia de invalidez; guardar intento por oferta/ciclo; garantizar una oferta pending por médico y claim único con lock order solicitud → disponibilidad → oferta | Deno tests FCM; SQL wake-up/ACL/contratos; dos sesiones Postgres paralelas prueban selección y claim; replay+CI PASS en HEAD exacto; revisión e integración | `@ecucondorSA` |
| 4 | Registrar un QR opaco, único y revocable por acrílico; resolverlo en servidor; vincular solicitud, pago y consulta al mismo QR; mantener acceso directo sin atribución; aplicar el mismo preflight server-side antes de crear solicitud/pago en ambos caminos | Dos acrílicos de una farmacia producen atribuciones separadas; QR desconocido/revocado se rechaza; acceso directo funciona; capacidad cero no crea solicitud ni checkout | `@ecucondorSA` |
| 5 | Libro financiero de doble partida, evidencia PSP y deduplicación de primera adquisición por país + CPF/DNI + teléfono normalizados | Contrato SQL de asientos equilibrados, clasificación de estados y clave compuesta; replay local | `@ecucondorSA` |
| 6 | Reembolsos idempotentes BR/MLB, elegibilidad preasignación, intentos con claves separadas y contracargo diferenciado; AR/MLA queda bloqueado hasta autorización separada | Readback PSP MLB, contrato SQL y tests BR; sin reembolsar solicitudes asignadas/llamadas ni alterar el broker AR | `@ecucondorSA`; depende de cuenta TEST MLB |
| 7 | Conciliación operativa y liquidaciones por AR/BR, conciliación de tarifas PSP, beneficiarios y diferencias pendientes | Extracto PSP/banco, payout references y cierre de saldo por moneda | `@ecucondorSA`; depende de cuentas y beneficiarios habilitados |
| 8 | Rate limit distribuido, controles anti-abuso y recuperación segura Web/Android | Tests positivos, negativos, concurrencia, expiración, revocación y abuso | `@ecucondorSA` |
| 9–10 | E2E clínico AR y BR, videollamada y documento final firmado/verificable | Referencia de proveedor, artefacto final y resultado de verificación | `@ecucondorSA`; depende de FCM, SFU, Farmalink/CUIR y Memed/ICP-Brasil |

## Límites de ejecución

- Staging no se declara reparado ni espejo de producción. Se usa CI local aislado para replay y contratos; no se hacen pruebas de proveedor en staging divergente.
- No se cambian switches productivos ni se ejecutan pagos, ofertas, llamadas o documentos sintéticos contra producción.
- No se modifican Farmalink/CUIR, Memed/ICP-Brasil, reglas de firma ni `versionCode`.
- Día 1 permanece **OPEN / READY FOR DAY 2**; PR #921 se integró por squash en `main` (`e748dedf...`).
- Día 2 se integró por squash en `main` mediante PR #922 (`8be8b8c6...`). La integración no sustituye evidencia E2E de Firebase/PSP/SFU.
- Día 3 está implementado en rama `feat/jordan-day-3-fcm-concurrency-2026-11-28`; no se declara DONE hasta que los tests añadidos, replay, CI y revisión pasen sobre el HEAD definitivo y se integre.
- Día 4 registra QR opacos por acrílico, atribución server-side y preflight QR/directo. El preflight es una fotografía de capacidad; no reserva un médico ni garantiza que la capacidad siga disponible hasta la asignación. Mantener esta limitación como bloqueo operativo hasta resolver la reserva sin alterar el esquema payment-first.
- Día 5 incorpora libro de doble partida y primera adquisición por país + CPF/DNI + teléfono normalizados. CPF se valida con 11 dígitos y DNI AR con 5–10; exige ambos datos para acreditar primera adquisición. Pendiente de replay, review y evidencia PSP.
- Día 6 implementa reembolsos BR/MLB idempotentes, bloquea solicitudes asignadas o con llamada y separa refund de chargeback. La ruta AR/MLA devuelve un bloqueo explícito y no invoca ni modifica el broker argentino. Pendiente replay, CI y readback real MLB.
- El token FCM almacenado no prueba que Firebase lo considere vigente ni que el dispositivo reciba el push. `accepted_by_fcm` solo representa aceptación del proveedor, no entrega al teléfono ni aceptación humana.
- No declarar GO comercial con el cierre documental o la aceptación de un médico; siguen pendientes pagos, SFU, documento final y conciliación por país.

## Resultado al corte

**DÍA 1 = OPEN / READY FOR DAY 2.**  
PR #921 y PR #922 están integrados en `main` por squash, en orden. El Día 3 está implementado en rama separada y pendiente de ejecutar sus nuevos gates sobre el HEAD final, revisión e integración. **Día 3 no está DONE todavía. GO comercial continúa NO-GO** hasta acreditar E2E AR y BR.
