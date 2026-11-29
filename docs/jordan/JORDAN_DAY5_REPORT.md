# Jordan — Día 5: pagos, ledger y distribución financiera

**Fecha:** 2026-11-29  
**Rama:** `feat/jordan-day-5-financial-ledger-2026-11-29`  
**Base:** rama Día 4 `feat/jordan-day-4-acrylic-qr-capacity-2026-11-28`  
**Alcance:** exclusivamente canal comercial Jordan en Brasil (BRL / Mercado Pago MLB).

## Implementado en código

1. **Historial financiero append-only.** `pharmacy_dispatch_payment_events` registra estados internos y evidencia PSP verificada. `pharmacy_dispatch_financial_ledger` registra cobro, honorario reservado, comisión generada, margen bruto, tarifa PSP y margen neto cuando el proveedor informa los importes. Las tablas tienen RLS, privilegios de cliente revocados y triggers que impiden UPDATE/DELETE.

2. **Aprobación con verificación de proveedor.** Webhook compartido conserva la validación HMAC. En Jordan BR, los detalles de pago recuperados desde Mercado Pago pasan por `users/me` para comprobar identidad del vendedor, país BR y site MLB, además de importe, moneda, `external_reference`, metadata, collector ID, ID numérico y vínculo único con la solicitud. La aprobación manual no puede crear aprobación financiera Jordan.

3. **Idempotencia y concurrencia.** La RPC `apply_jordan_payment_evidence` bloquea solicitud y pago, inserta evento con clave idempotente y distribuye asientos en la misma transacción. El payment ID repetido no duplica el ledger. Dos payment IDs para una misma solicitud conservan el pago original y activan revisión.

4. **Vencimientos.** Una aprobación recibida para una solicitud `expired` o `cancelled` queda en `under_review`. No reabre la búsqueda ni genera asignación nueva.

5. **Distribución económica configurable.** Se usan los valores activos de `pharmacy_dispatch_pricing_configs`, no montos duplicados en el código SQL. La referencia comercial sigue siendo R$79 cobrado, R$40 honorario, R$10 comisión, R$29 margen bruto previo a costos cuando existe atribución/beneficiario válidos. Sin comisión elegible, el margen bruto se calcula sin restar R$10. No se calcula margen neto cuando el PSP no informa el fee/net recibido.

6. **Atribución y comisión.** Solo se genera comisión cuando el QR individual registrado, la farmacia, el source code y el partner Jordan activo coinciden. La clave de primera adquisición usa conjuntamente país BR + CPF normalizado + teléfono normalizado; no se deduplica por uno solo de esos campos. No se declara KYC.

7. **Referencias de pagos a beneficiarios.** El administrador puede declarar una referencia de transferencia para comisión u honorario. El sistema registra el evento y un asiento `*_payout_reported` con estado `pending_reconciliation`; no cambia `commercial_referral_commissions.status`, no cambia `doctor_earnings.status` y no escribe asientos `*_settled`. Una referencia manual, incluso si contiene un número bancario, no demuestra movimiento efectivo. Solo Día 7, al contrastar extracto externo, puede generar `*_settled`.

7. **Interfaces y recuperación.** El webhook, consulta de estado y recuperación administrativa utilizan el mismo flujo Jordan. El endpoint financiero expone eventos y asientos sin PII clínica. La ruta de pagos no Jordan mantiene su conciliación anterior; Argentina conserva la ruta separada.

## Pruebas incorporadas

- Vitest: normalización de estados PSP y cálculo de fee a partir de `fee_details` o gross/net recibidos.
- SQL contract: RLS/ACL, append-only, permisos service_role, RPC de aplicación y registro de referencias pendientes, estado `under_review`, seller checks y clave compuesta de atribución.
- CI y Migration Replay: añadido el contrato SQL para ejecutarse en Supabase local descartable.
- Matriz: JF-063 a JF-088.

## Límites y bloqueos

- **No ejecutado aún:** Vitest, typecheck, CI, Migration Replay ni prueba concurrente real en PostgreSQL. El PR debe aportar esos resultados antes de marcar DONE.
- **No ejecutado:** webhook real, checkout TEST, readback real de cuenta MLB y validación de fee real de Mercado Pago. Sin cuenta TEST disponible, estos casos quedan BLOCKED, no PASS.
- **No aplicado:** ninguna migración en Supabase staging o producción.
- **No se habilitó:** switch comercial, cobros reales, desembolsos ni despliegues.
- **Días 3–4:** el Día 3 aún no está integrado en la base del Día 4. Este trabajo está apilado sobre la rama Día 4 y no se debe integrar en main hasta cerrar la secuencia D3 → D4 → D5.
- **Día 6:** las devoluciones y chargebacks quedan `under_review`; su reembolso, reversión y reintento idempotente pertenecen al Día 6.
- **Día 7:** debe importar/consultar evidencia externa AR y BR, conciliar cobros, comisiones, honorarios y reversos, y convertir reportes pendientes en `settled` solo tras comprobar el movimiento efectivo. Los formatos de extractos, proveedores/cuentas y responsables siguen por definir.

## Decisión

**DÍA 5 = IMPLEMENTADO EN RAMA / PENDIENTE DE VALIDACIÓN.**  
No se declara DONE ni GO comercial hasta que Migration Replay, CI, pruebas de concurrencia y verificación PSP TEST terminen en PASS sobre la secuencia integrada.


## Límite financiero reforzado — definición del Día 7

- Una referencia ingresada por operador se almacena como declaración pendiente de conciliación, nunca como prueba de pago.
- Los asientos `commercial_commission_settled` y `doctor_fee_settled` quedan reservados para evidencia externa conciliada del Día 7.
- Un `doctor_earnings.status='paid'` legado se muestra como estado operativo; no computa como liquidación verificada si no existe asiento conciliado.
- Los reembolsos y reversos se originan en el Día 6; el Día 7 solo comprueba su correspondencia con PSP, movimiento bancario, cobro original y comisión/honorario revertidos.
- No se inicia ninguna transferencia ni reembolso desde la conciliación.


## Implementación añadida — Día 7 (2026-11-29)

Se incorporó el motor base de conciliación en la misma rama:

- Migración `20261129120000_jordan_day7_reconciliation_engine.sql`: manifiestos de extractos con SHA-256, movimientos externos y asignaciones append-only.
- API admin `/api/admin/finance/jordan-reconciliation`: crear lote, importar movimientos normalizados, asignar a cobros/comisiones/honorarios/devoluciones y consultar estados.
- Vista `jordan_reconciliation_status`: calcula `pending`, `observed`, `reconciled` o `settled`; settled requiere transferencia bancaria de salida totalmente distribuida y obligaciones cubiertas.
- Contrato SQL `supabase/tests/jordan_day7_reconciliation_contract.sql`: RLS, ACL, RPCs no accesibles a anon/authenticated, triggers append-only y aislamiento de país/rail.
- Proveedor identificado por código: Mercado Pago MLA/ARS para AR (broker de empresa) y Mercado Pago MLB/BRL para BR (API directa). Cuentas bancarias y formatos reales todavía no confirmados.

El motor no ejecuta pagos ni refunds y no cambia flags legacy a paid. No se importaron extractos reales; el cierre financiero operativo sigue BLOCKED hasta disponer de fuentes originales. Refunds parciales dependen del registro local del Día 6.

La primera ejecución CI/Migration Replay detectó errores previos del PR (variable de kiosco inexistente, mock sin RPC y parser de regex con ancla dollar). Se corrigieron en la rama; los resultados de la nueva ejecución están pendientes.
