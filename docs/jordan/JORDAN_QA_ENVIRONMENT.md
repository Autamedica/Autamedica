# Jordan + Farmacia Express — Entorno QA y dependencias externas

**Corte:** 2026-11-28  
**Día 1:** **OPEN / READY FOR DAY 2**  
**Regla:** ningún test destructivo ni transacción artificial contra producción.

## Decisión de entorno QA para el Día 1

La base staging existente no es apta para validar Gen2 completo. No se la declara espejo de producción ni se intenta reparar su historial durante el Día 1.

| Recurso | Estado verificado | Uso autorizado |
|---|---|---|
| Producción `qxjjrpksmwwrmubhvjew` | ACTIVE_HEALTHY; 387 migraciones; switches operativos encendidos | Solo lectura; prohibidos fixtures, pagos, ofertas, llamadas y documentos sintéticos |
| Staging `qqevyncgnanpmvauehys` | ACTIVE_HEALTHY; 227 migraciones; esquema divergente | No usar para E2E Gen2 ni para pruebas destructivas |
| CI Supabase local aislado | Run `46201781541` sobre el SHA exacto de main `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`; replay de todas las migraciones, RLS y backup descartable verificado: SUCCESS | Alternativa QA aceptada para replay, contratos SQL y validaciones aisladas del Día 1 |

### Hechos de divergencia de staging

- Producción: 387 migraciones registradas; primera `20260222000000`, última `20261128150000`.
- Staging: 227; primera `20260222000000`, última `20261128140000`.
- Versiones comunes: 175; solo producción: 212; solo staging: 52.
- En staging faltan las tablas `dispatch_offers`, `pharmacy_guest_dispatch_sessions` y `pharmacy_dispatch_pricing_configs`.
- `pharmacy_dispatch_requests` tampoco tiene paridad estructural con producción.

La diferencia neta de conteos no es una lista de migraciones pendientes. No ejecutar `migration repair`, no insertar versiones manualmente y no aplicar en masa las migraciones faltantes sin diff estructural y clasificación de staging-only.

### Alternativa local validada

Run [CI #46201781541](https://github.com/Autamedica/Autamedica/actions/runs/46201781541) terminó SUCCESS sobre el SHA exacto de main. Jobs:
- Build: SUCCESS.
- Lint: SUCCESS.
- Unit tests: SUCCESS.
- Clinical Edge RX (Deno): SUCCESS.
- Database & RLS: SUCCESS; Supabase local nuevo, replay completo, suite RLS y backup lógico desechable verificado.
- CI final: SUCCESS.

Esta evidencia abre la etapa de preparación y sirve para pruebas contractuales/SQL reproducibles. No prueba PSP, entrega push, aceptación real, SFU, reembolso ni documento final de proveedor.

No se creó una rama Supabase persistente: su costo incremental no es necesario para la aceptación del Día 1. Antes de los E2E de proveedor, se deberá escoger entre reconstrucción controlada de staging o QA efímero/persistente con costo aprobado y aislamiento comprobado.

## Proveedores y pruebas externas

| Servicio | Implementación observada | Evidencia pendiente | Día |
|---|---|---|---|
| Mercado Pago BR (MLB) | Checkout, consulta y reconciliación de pago implementados; ruta administrativa de refund existe para un caso de expiración pagada | Cuenta TEST, comprador/vendedor test, webhook, refund y read-back del proveedor | 5–7 |
| Mercado Pago AR (MLA) | Broker segregado con firma portal→broker; acciones observadas: create_preference, get_payment, search_payment | Agregar/definir operación refund en broker según contrato del proveedor; idempotencia; consultar pago/refund luego de ordenar; probar con cuenta TEST MLA | 5–7 |
| FCM | Matcher puede emitir push con TTL de oferta de 30s | Token de dispositivo QA, señal de entrega cuando esté disponible, caso no entregado, expiración y rotación | 2–3 |
| Cloudflare Calls/SFU | Binding de sala y token invitado existentes | Credenciales QA, habitación sintética, conexión, reconexión y cierre | 9–10 |
| Farmalink/CUIR | Integración clínica AR existente | Homologación/credencial QA y documento final de prueba con trazabilidad/validación | 9–10 |
| Memed/ICP-Brasil | Integración clínica BR existente | Ambiente TEST, documento final y evidencia de firma conforme al contrato | 9–10 |

### Estrategia de reembolso AR para validar en Día 6

El broker AR no muestra actualmente una acción de reembolso; no se simuló ni ejecutó ninguna devolución. El diseño de prueba queda así:
1. Tomar el `payment_id` original confirmado por MLA y el monto efectivamente cobrado.
2. Solicitar reembolso al endpoint de pagos/reembolsos del proveedor usando una clave de idempotencia estable por operación de devolución.
3. Para reembolso parcial, enviar monto; para total, usar la operación de reembolso total conforme al contrato de Mercado Pago.
4. Consultar de nuevo el pago y sus reembolsos; no cambiar el estado local a `refunded` solo porque el broker aceptó una solicitud.
5. Conciliar monto devuelto, saldo, comisión y honorario; duplicar el webhook y repetir la misma clave sin duplicar reembolso ni reversión contable.

La ruta exacta y los permisos deben confirmarse con el contrato/API oficial de Mercado Pago disponible para cuenta MLA. La secuencia es diseño pendiente, no implementación ni evidencia de proveedor. El test exige cuenta y pago de prueba MLA.

## Cuentas, fixtures y roles requeridos

- Médico AR QA con matrícula de prueba aceptada por el ambiente aislado y aprobación administrativa de QA.
- Médico BR QA con CRM/UF sintético solo en ambiente no productivo y firma de prueba permitida por Memed.
- Especialista QA con opt-in explícito y configurable, nunca habilitado por defecto.
- Pacientes invitados AR/BR sintéticos.
- Partner JORDAN QA y farmacias/kiosks QA no vinculados a pacientes reales.
- Operador QA para supervisión y conciliación de proveedor.
- DRI/coordinación del plan y PR documental: `@ecucondorSA`. Esto no acredita que los responsables externos de cada proveedor ya hayan sido nombrados.

No usar CPF/DNI real ni datos de personas reales. No copiar tokens, credenciales ni contraseñas a issues, fixtures o logs.

## Aislamiento y controles

- No se leyó valor alguno de secrets.
- `GUEST_TOKEN_SECRET` aparece configurado en Web y Doctors productivos; no se comprobó fortaleza, unicidad ni runtime efectivo.
- Cloudflare Preview de `autamedica-web` reporta `ENABLE_JORDAN_PAYMENTS=true`; no se demostró que use DB y cuentas PSP aisladas de producción. **No ejecutar pagos ni E2E de checkout en ese Preview** hasta probar aislamiento y credenciales TEST.
- Las credenciales de producción y preview deben ser separadas y comprobadas antes de habilitar checkout QA.
- Rate limits y tokens nunca se registran en logs/telemetría; la tabla de recuperación almacena digest del token, no el token original.
- El endpoint Web de recuperación devuelve respuesta genérica para combinación inexistente/incorrecta; no muestra rate limiting explícito por IP/dispositivo. La protección distribuida queda para Día 8.

## Secuencia controlada para recuperar un entorno E2E

1. Respaldar e inventariar staging sin alterarlo.
2. Comparar migraciones, objetos, columnas, índices, funciones, triggers y policies; clasificar las 52 versiones staging-only y las 212 prod-only.
3. Producir diff estructural real y determinar si conviene reconstrucción desde Git o un branch QA efímero.
4. Probar el plan en entorno descartable; registrar costo si se elige una rama persistente.
5. Aplicar solo migraciones revisadas, en orden, y ejecutar replay, RLS y backup.
6. Aislar PSP/FCM/SFU y credenciales de proveedores.
7. Habilitar fixtures sintéticos y recién entonces ejecutar E2E; nunca apuntar tests artificiales a producción.

## Dependencias externas bloqueantes del lanzamiento

1. Cuenta/pago TEST MLA y procedimiento de refund validado.
2. Cuenta/pago TEST MLB y refund/reconciliación.
3. FCM QA con token de dispositivo y prueba de entrega/no entrega.
4. Cloudflare Calls/SFU QA de extremo a extremo.
5. Farmalink/CUIR QA y documento AR final de prueba.
6. Memed/ICP-Brasil QA y documento BR final de prueba.
7. Responsables de proveedor, financiero y operación identificados; DRI del plan coordina los pendientes.

**Conclusión QA del Día 1:** OPEN. Existe evidencia suficiente para comenzar Día 2 con CI local aislado. Staging sigue no apto para E2E y el lanzamiento comercial continúa NO-GO hasta las pruebas reales de proveedor.
