# Día 5 — Libro financiero, conciliación y clave de primera adquisición

**Alcance:** contabilidad de Farmacia Express AR/BR. No ejecuta pagos, liquidaciones ni reembolsos reales. No modifica contratos clínicos, Farmalink/CUIR, Memed/ICP-Brasil o reglas de firma.

## Reglas económicas configuradas

| País | Precio consulta | Honorario médico | Comisión canal | Diferencia bruta antes de costos |
|---|---:|---:|---:|---:|
| BR | R$ 79,00 | R$ 40,00 | R$ 10,00 | R$ 29,00 |
| AR | ARS 15.000 | ARS 8.000 | ARS 2.000 | ARS 5.000 |

Los valores son importes de configuración. La diferencia bruta no es utilidad neta: faltan tarifas reales del PSP, impuestos, devoluciones, costos operativos y eventuales obligaciones de liquidación.

## Libro de doble partida

La migración \`20261129090000_jordan_financial_ledger_and_composite_referral_key.sql\` incorpora:
- Eventos financieros idempotentes y asientos de débito/crédito por moneda.
- Cobro verificado: débito a cuenta por cobrar del PSP y crédito a ingreso de consulta.
- Honorario médico: costo y obligación al crearse el earning; salida de obligación cuando el sistema registra el pago.
- Comisión de canal: gasto y obligación al quedar elegible; pago o reversión como eventos separados.
- Reembolso y tarifa PSP como categorías independientes. El estado `charged_back` se conserva separado, pero el importe disputado no se infiere del estado del pago: requiere lectura del caso `/v1/chargebacks/{case_id}` y su `amount` antes de crear el asiento monetario.
- Importes en unidades menores (centavos/centavos de ARS). Solo se registra tarifa del PSP cuando viene informada por evidencia del proveedor; no se estima.

Cada evento crea dos asientos por igual importe y moneda. La tabla financiera es privada para clientes; los roles cliente no reciben SELECT ni escritura. El evento del libro no demuestra liquidación bancaria: la conciliación de caja/beneficiario sigue requiriendo referencia y readback del proveedor o banco.

## Deduplicación de primera adquisición

La clave de negocio se compone de:
\`país + documento normalizado (CPF/DNI) + teléfono normalizado\`.

La comisión exige que ambos identificadores estén presentes y compara el par completo. Un documento coincidente con teléfono distinto, o teléfono coincidente con documento distinto, no bloquea por sí solo una nueva clave. Se serializa la comprobación con un lock transaccional para evitar duplicados concurrentes. Si falta un dato, no se acredita la comisión por primera adquisición.

## Estados financieros

- \`approved\`: PSP confirmó el cobro.
- \`partially_refunded\`: el PSP informó devolución menor al importe total.
- \`refunded\`: importe completo devuelto según readback del PSP.
- \`charged_back\`: contracargo/disputa, no un reembolso.
- Las comisiones se revierten al presentarse devolución parcial/total o contracargo. El ledger conserva el evento y el importe, no borra la historia.

Los estados del pago no sustituyen los estados de la solicitud clínica. Un evento de pago no asigna médico ni acredita llamada o documento clínico.

## Pruebas añadidas

- Contrato SQL de normalización por país, documento y teléfono.
- Contrato que exige comparación AND del par completo (no OR entre documento y teléfono).
- Contrato de ACL/RLS y balance de los asientos.
- Replay local incorpora \`pharmacy_dispatch_financial_ledger_contract.sql\`.
- Test unitario de clasificación separa reembolso parcial, total y contracargo.

## Pendiente de aceptación externa

No se validaron llamadas reales de Mercado Pago ni readbacks en sandbox MLA/MLB, liquidaciones bancarias ni tarifas PSP reales. El libro técnico y sus contratos no sustituyen conciliación operativa del proveedor. No declarar Día 5 DONE hasta que el replay/CI pase en HEAD final, haya review y se adjunte evidencia de proveedor para AR y BR.
