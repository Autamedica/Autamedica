# Día 7 — Comisiones y liquidaciones: motor de conciliación

**Estado:** MOTOR BASE IMPLEMENTADO EN RAMA / VALIDACIÓN E2E FINANCIERA PENDIENTE.  
**Migración:** `20261129120000_jordan_day7_reconciliation_engine.sql`  
**API:** `/api/admin/finance/jordan-reconciliation`  
**Contrato SQL:** `supabase/tests/jordan_day7_reconciliation_contract.sql`

## 1. Objetivo y límite

Día 7 recibe movimientos originados en los Días 5 y 6 y permite vincular evidencia externa con cobros, comisiones, honorarios y reversiones. No vuelve a implementar checkout, aprobación de pagos ni la ejecución de refunds/chargebacks.

El motor no envía transferencias ni reembolsos. No modifica el historial original. Una referencia manual o un campo local `paid` nunca crea estado `settled`.

## 2. Fuentes identificadas por país

| País | Cobro PSP identificado en el código | Cuenta/sitio | Moneda | Evidencia bancaria |
|---|---|---|---|---|
| Brasil | Mercado Pago, API directa y lectura de cuenta `users/me` | MLB / `country_id=BR` | BRL | Extracto de la cuenta bancaria receptora/pagadora: entidad y cuenta todavía no identificadas |
| Argentina | Mercado Pago mediante broker de empresa `/api/ops/mercadopago/argentina-broker`; el portal no recibe el token MLA | MLA | ARS | Extracto de la cuenta bancaria receptora/pagadora: entidad y cuenta todavía no identificadas |

La separación AR/BR es obligatoria: MLA/ARS no puede conciliar con MLB/BRL. Farmalink/CUIR y Memed/ICP-Brasil siguen siendo circuitos de receta/dispensación/firma; no se los trata como proveedores de fondos.

**Evidencia confirmada:** el checkout AR utiliza el broker de Mercado Pago y consulta pagos por `dispatchId`; BR utiliza el token MLB y valida cuenta/sitio.  
**Dato pendiente:** nombres de las cuentas bancarias, titulares, formatos reales de extractos, campos externos, frecuencia de liquidación y credenciales de lectura. No se inventan.

## 3. Implementación incorporada

La migración crea tres registros append-only, con RLS habilitado y acceso de escritura/lectura reservado a `service_role`:

1. `jordan_reconciliation_batches`: manifiesto de extracto, país, rail, cuenta, período, actor y SHA-256 del archivo fuente.
2. `jordan_reconciliation_movements`: movimientos externos inmutables, IDs del proveedor, importe, moneda, dirección, fecha y evidencia.
3. `jordan_reconciliation_allocations`: vínculo inmutable entre movimiento externo y entidad local (cobro, comisión, honorario o devolución).
4. `jordan_reconciliation_source_verifications`: atestaciones inmutables de autenticidad de fuente; solo el RPC server-side `verify_jordan_reconciliation_batch_source` puede registrarlas, exige `platform_admin` y método coherente con el tipo de extracto.

La API de administración admite:
- `create_batch`: registrar el manifiesto y huella SHA-256 del extracto.
- `ingest_movements`: importar hasta 500 movimientos normalizados por solicitud, de forma idempotente.
- `allocate`: asignar un movimiento a una entidad local luego de validar país, moneda, identidad y elegibilidad.
- `GET`: consultar la vista de estado derivado.

Los RPC de ingesta validan rol administrativo; el RPC de verificación de fuente exige `platform_admin` y no está expuesto por el endpoint público de administración. Las tablas y atestaciones son append-only y no tienen permisos para `anon` ni `authenticated`. El endpoint no recibe credenciales del proveedor ni dispara transferencias.

## 4. Reglas de correlación implementadas

- **Cobro paciente:** país + sitio/cuenta + ID externo de pago; debe coincidir con el ID del pago local, moneda e importe. Rechaza placeholders manuales y pagos sin estado aprobado.
- **Comisión:** requiere comisión local elegible, socio Jordan, país/moneda coincidentes y movimiento bancario de salida.
- **Honorario médico:** requiere prestación completada, médico asignado, pago real del paciente aprobado y movimiento bancario de salida. En BR exige además verificación PSP y vendedor MLB.
- **Devolución:** requiere pago local en estado `refunded`, ID de pago original coincidente y movimiento PSP de salida tipo refund/chargeback.
- **Parciales y lotes:** las asignaciones se registran por importe y entidad; una transferencia agrupada solo se considera liquidada cuando todas sus asignaciones cubren exactamente el movimiento externo y cada obligación local está cubierta por completo.

Los movimientos repetidos son idempotentes por lote + ID externo. Reutilizar un ID externo con otro importe, moneda o tipo se rechaza.

## 5. Estados derivados

La vista `jordan_reconciliation_status` calcula el estado sin actualizar ni borrar el origen:

| Estado | Regla |
|---|---|
| `pending` | la asignación válida todavía no cubre el importe local total |
| `observed` | identidad, elegibilidad, país, moneda o movimiento no coinciden |
| `reconciled` | movimiento PSP y registro local coinciden, pero no prueba por sí mismo transferencia bancaria |
| `settled` | movimiento de extracto bancario de salida, completamente distribuido entre obligaciones elegibles y sin diferencia |

Una referencia de transferencia declarada por un administrador permanece pendiente. Un movimiento bancario parcial no liquida la obligación completa. Un lote no se liquida hasta que la suma asignada sea exactamente igual al importe externo.

## 6. Límites pendientes para cierre operativo

El motor y el endpoint están en la rama, pero no se puede afirmar conciliación real sin las fuentes originales. Quedan bloqueantes:

1. Obtener extractos reales MLA, MLB y bancarios de prueba, sin exponer credenciales en el portal, y conectar un adaptador confiable que pueda autenticar la fuente y llamar al RPC de verificación.
2. Confirmar titulares/cuentas bancarias de origen y destino, y sus formatos/API.
3. Implementar o configurar parsers específicos de cada extracto y conservar el archivo original en almacenamiento privado con su SHA-256 verificable; hoy el manifiesto guarda el hash y referencia, pero no almacena el archivo binario.
4. Ejecutar matching E2E de cobros, fees, liquidaciones PSP, comisiones y honorarios con IDs reales de sandbox.
5. Integrar las entidades de refund/reversal emitidas por Día 6. El motor actual reconoce refund/chargeback total contra el pago original; los refunds parciales requieren el identificador e importe local que debe producir Día 6.
6. Definir responsable de importación, resolución de observaciones, aprobación de cierre y periodicidad contable.
7. Validar los contratos SQL y las pruebas independientes AR/BR en Supabase descartable.

No se habilita un botón que declare liquidado un movimiento por decisión administrativa. La evidencia de extracto es requisito.

## 7. Casos de aceptación

- Cobro exacto por Mercado Pago MLB y por broker MLA, cada uno en su moneda/sitio.
- Cobro local sin contraparte externa: pendiente.
- ID externo duplicado con payload idéntico: idempotente.
- ID externo repetido con importe/moneda distintos: rechazado.
- Pago manual o placeholder sin ID PSP real: no conciliable como cobro PSP.
- Comisión elegible + transferencia bancaria exacta: liquidación derivada.
- Honorario sin pago paciente real o sin servicio completado: observado/no conciliable.
- Pago parcial: pendiente hasta cubrir el total.
- Un débito bancario agrupado en varias obligaciones: settled solo cuando la suma de asignaciones cierra exactamente.
- Refund/chargeback sin movimiento PSP externo: pendiente; no se borra ni se recrea el refund.
- Extracto AR aplicado a operación BR o viceversa: rechazado por rail/moneda.
- Movimiento bancario huérfano: queda sin asignación y no crea comisión ni honorario.

## 8. Criterio de cierre

Día 7 puede declararse técnicamente implementado cuando migración, endpoint y contratos pasen CI. Solo puede declararse **cierre financiero operativo** después de importar y conciliar extractos reales por separado en AR y BR, sin diferencias inexplicadas.

No se ejecutaron migraciones remotas, no se desplegó, no se tocaron switches ni secretos, y no se realizaron pagos, reembolsos ni transferencias.
