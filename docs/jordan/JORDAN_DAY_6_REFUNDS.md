# Día 6 — Cancelación, reembolso e idempotencia

**Alcance:** pagos de Farmacia Express en AR/BR. No modifica Farmalink/CUIR, Memed/ICP-Brasil ni reglas de firma. No ejecuta reembolsos reales durante CI.

## Reglas implementadas

- Cancelar una solicitud no equivale a devolver el dinero.
- Solo se solicita reembolso cuando la solicitud está `cancelled` o `expired`; una consulta `matched`, `in_call` o `completed` requiere revisión humana y queda fuera de la devolución automática.
- Se exige pago Mercado Pago real, ID numérico y estado proveedor consultado en vivo. Los pagos manuales/override no se reembolsan por este carril.
- La moneda, el importe, `external_reference`, `metadata.dispatch_id` y el país del proveedor se contrastan contra la solicitud/pago local antes de pedir la devolución.
- Se persiste una operación de reembolso antes de llamar al proveedor. La clave idempotente estable se reutiliza ante timeout/reintento; una operación aprobada es terminal.
- AR usa exclusivamente el broker MLA firmado y validado como cuenta AR/MLA. BR usa la cuenta MLB configurada para BR.
- El pago local pasa a `refunded` solo después de respuesta del proveedor confirmada y reconciliación. El trigger existente revierte la comisión asociada. No se genera liquidación ni se altera un honorario ya pagado.
- Un fallo/timeout no se interpreta como rechazo definitivo ni habilita un segundo cobro/devolución; la fila queda reintentable con la misma clave.

## Límites

- La tabla `pharmacy_dispatch_refunds` registra operación e idempotencia; no es por sí sola comprobante de dinero devuelto.
- Se admite una operación de reembolso total por pago. No se implementa reembolso parcial solicitado por importe arbitrario.
- Las decisiones administrativas existentes de solicitud pagada vencida (`expired_paid_dispatch`) usan el mismo servicio central.
- El Día 7 conserva conciliación PSP/ledger completa como tarea separada.
- No se aplicó migración remota ni se modificaron switches, secretos, deployments o cuentas de proveedor.

## Pruebas

JF-076: cancelada + pago aprobado → reembolso confirmado y pago local refunded.  
JF-077: solicitud expirada + pago aprobado → misma operación idempotente.  
JF-078: dos solicitudes concurrentes/reintento → una fila por pago y misma clave.  
JF-079: timeout tras aceptación del PSP → reintento reutiliza clave; no duplica refund.  
JF-080: pago pending/rejected/manual → no llamar al endpoint de refund.  
JF-081: país/moneda/importe/referencia/metadata discordantes → no llamar al PSP.  
JF-082: solicitud matched/in_call/completed → revisión humana, sin refund automático.  
JF-083: respuesta pending/failed → no marcar pago refunded ni cerrar conciliación.  
JF-084: proveedor confirma refund → trigger revierte comisión elegible/pagada una sola vez.  
JF-085: AR usa broker MLA; BR usa MLB; ninguna credencial cruza de país.

**Aceptación pendiente:** Migration Replay, tests API/SQL, CI, revisión de código y merge. No habilita GO comercial.
