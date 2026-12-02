# Día 6 — Cancelación, reembolso e idempotencia

**Alcance de esta PR:** reembolsos de Farmacia Express en Brasil (MLB/BRL). Argentina queda bloqueada en el servicio común hasta una autorización separada para ampliar el broker MLA. Esta PR no modifica `argentina-broker.ts`, Farmalink/CUIR, Memed/ICP-Brasil ni reglas de firma. No ejecuta reembolsos reales durante CI.

## Elegibilidad estricta

Una devolución por cancelación solo puede iniciarse si la solicitud está en \`cancelled\` o \`expired\` y nunca tuvo médico asignado ni llamada (\`assigned_doctor_id\`, \`call_id\`, \`call_started_at\` deben ser NULL).

La regla se aplica en tres puntos:
1. API de cancelación del paciente: filtros atómicos también exigen que no exista asignación/llamada.
2. Servicio financiero: vuelve a leer el estado y aplica \`isPharmacyDispatchRefundEligible\`.
3. Triggers de revisión administrativa: solo generan aprobación para una transición desde \`searching\`/\`expired\` sin asignación/llamada; el pago tardío también se excluye si ya hubo médico o llamada.

Una transición automática de \`in_call\` a \`cancelled\` no se convierte en una devolución elegible.

## Evidencia PSP y ejecución

- Solo pagos Mercado Pago con ID numérico y consulta directa al proveedor. Se validan país/cuenta, moneda, importe, \`external_reference\`, \`metadata.dispatch_id\` y tipo de pago.
- Pagos manuales/override no usan este carril.
- La operación de reembolso se persiste antes de llamar al PSP.
- Cada intento queda en \`pharmacy_dispatch_refund_attempts\`, con número y clave idempotente propia. Un timeout o estado pendiente conserva la misma clave; solo rechazo/fallo terminal documentado habilita un nuevo intento con otra clave.
- La aceptación HTTP del POST no marca un pago como devuelto: se exige una consulta posterior al pago. \`approved\` en la tabla de reembolso representa devolución total verificada; \`pending\` representa aceptación todavía no conciliada.
- `partially_refunded`, `refunded` y `charged_back` son estados distintos. Un contracargo no llama al endpoint de refund. El estado del pago no aporta por sí solo el importe disputado: para asentarlo se requiere consultar `GET /v1/chargebacks/{case_id}`, comprobar que el pago figure asociado y registrar el campo `amount`. Hasta integrar esa consulta, el código no infiere ni contabiliza el importe del contracargo. Si el PSP ya informó devolución parcial, el servicio conserva ese estado y no repite automáticamente el mismo importe; requiere resolución administrativa del remanente.
- Los triggers de aprobación de reembolso solo encolan solicitudes BR/MLB. El endpoint rechaza `care_country=AR` antes de leer o escribir la entidad de pago/reembolso; responde `pharmacy_refund_argentina_requires_separate_authorization`. La bandeja de administración no muestra acción de reembolso AR. No se llama al broker MLA ni se agrega la acción `refund_payment` en el broker protegido.

## Restricciones y límites

- Una cancelación de consulta no equivale a devolver el dinero.
- Una solicitud asignada o con llamada creada/iniciada no es elegible para devolución por este flujo, incluso si el status cambió posteriormente a \`cancelled\`.
- Una operación de refund por pago; no hay importe arbitrario enviado por el paciente.
- Un rechazo definitivo habilita nuevo intento numerado; timeout, red o estado pendiente nunca generan una clave nueva.
- El libro de Día 5 registra la evidencia financiera; no prueba liquidación bancaria.
- No hay sandbox MLB ejecutado, reembolso real, migración remota ni despliegue. La ruta AR/MLA permanece fuera de alcance y requiere una PR separada expresamente autorizada. Día 7 conserva conciliación bancaria/PSP y liquidaciones.

## Pruebas incorporadas

- Contrato SQL: RLS, claves únicas, trigger de inmutabilidad, trigger de cancelación solo preasignación y tabla de intentos.
- Unit tests de elegibilidad: permite solo cancelada/expirada sin asignación ni llamada; rechaza asignada, llamada creada o iniciada.
- Migration Replay añade \`pharmacy_dispatch_refunds_idempotency.sql\` después de los contratos de D3, D4 y D5.
- No existe evidencia de ejecución del replay/CI sobre el HEAD final todavía.

**Estado histórico (PR #942):** código BR preparado en rama; AR/MLA estaba fuera de alcance de aquella PR.

---

## Actualización 2026-12-02 — Extensión binacional AR (MLA/ARS)

- La migración `20261202031500_jordan_ar_refunds_and_partner_payout_destinations.sql` reemplaza la restricción BR-only por paridad estricta país/moneda (`BR/BRL` y `AR/ARS`) en `pharmacy_dispatch_refunds`, en `enforce_br_pharmacy_dispatch_refund()` y en los triggers de cola administrativa (`queue_cancelled_paid_dispatch_refund_review`, `queue_late_paid_cancelled_dispatch_refund_review`).
- `apps/web/src/pages/api/ops/mercadopago/argentina-broker.ts` incorpora la acción autenticada por HMAC `refund_payment` con readback previo obligatorio contra MLA (`/v1/payments/{id}` + verificación `ARS`, `pharm:{dispatchId}`, `metadata.payment_type`, `metadata.dispatch_id`) y `X-Idempotency-Key`. El portal de pacientes y Admin siguen sin recibir el token MLA.
- `apps/web/src/lib/pharmacy/payments/refunds.ts` enruta `AR` a través del broker firmado (`get_payment` → `refund_payment` → `get_payment` readback) y mantiene `BR` en MLB directo, conservando la elegibilidad estricta pre-asignación y la separación de `partially_refunded`, `refunded` y `charged_back`.
- **Pendiente externo:** pruebas reales con cuentas TEST MLA y MLB y readback de proveedor. No habilita GO comercial por sí solo.
