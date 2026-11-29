# Día 7 — Comisiones y liquidaciones: especificación de conciliación

**Estado:** ALCANCE DE NEGOCIO CONFIRMADO / ESPECIFICACIÓN OPERATIVA INCOMPLETA / NO IMPLEMENTAR AÚN.

## 1. Objetivo

Cerrar la conciliación financiera de AutaMedica. El Día 7 no vuelve a implementar checkout, aprobación de pagos, reembolsos ni contracargos: recibe los movimientos y registros de los Días 5 y 6 y demuestra que coinciden con las fuentes externas y con los fondos efectivamente movidos.

## 2. Alcance separado

1. Cobros confirmados al paciente: comparar cada cobro local con el movimiento/settlement informado por el proveedor de pagos.
2. Comisiones de socio o farmacia: confirmar elegibilidad, unicidad, importe, reversos y transferencia efectiva al beneficiario.
3. Honorarios médicos: verificar que el paciente fue cobrado, la prestación quedó completada y el importe fue efectivamente transferido al médico.
4. Devoluciones y reversiones: comprobar la devolución en proveedor/banco y su correspondencia con el cobro original, la comisión y el honorario que corresponda revertir.
5. Fondos: separar importes pendientes, en tránsito, observados y efectivamente liquidados. Un registro local \`paid\` o una referencia escrita manualmente no bastan.

## 3. Fuentes de evidencia por país

| País | Evidencia externa requerida | Estado de definición |
|---|---|---|
| Brasil | API/reporte de Mercado Pago cuenta Mercado Livre Brasil (MLB), movimientos de liquidación/fees/refunds y extracto bancario de la cuenta receptora/pagadora | proveedor identificado para cobros; formatos y cuentas bancarias pendientes |
| Argentina | API/reporte del proveedor de cobro realmente usado por el circuito AR y extracto bancario de la cuenta receptora/pagadora | identificar formalmente proveedor, cuenta, formatos y referencias; no asumir que Farmalink/CUIR es la fuente del dinero |

Farmalink/CUIR y Memed/ICP-Brasil son circuitos de receta/dispensación/firma; no se deben tratar como fuentes de liquidación financiera salvo que exista evidencia contractual y técnica específica de movimientos de fondos.

## 4. Claves de correlación — propuesta sujeta a validación

No hay todavía un identificador externo universal confirmado para ambos países. La conciliación debe usar una cadena de claves, no depender de un campo manual aislado:

- **Cobro paciente:** país + proveedor/cuenta + ID de pago del proveedor; enlace interno a \`dispatch_payment_id\` / \`appointment_payment_id\` y \`dispatch_request_id\` / \`appointment_id\`.
- **Comisión:** \`commission_id\` + operación/pago original; enlace a \`dispatch_payment_id\`, \`dispatch_request_id\`, \`referral_partner_id\` y movimiento de salida externo.
- **Honorario médico:** \`doctor_earning_id\` + prestación completada; enlace a pago original, \`dispatch_request_id\` o \`appointment_id\`, \`doctor_id\` y movimiento de salida.
- **Devolución/contracargo:** ID externo de refund/chargeback + ID de pago original; enlace a la reversión local y a los asientos compensatorios.

La clave técnica exacta por proveedor, cuenta, lote y país debe cerrarse cuando se conozcan los formatos reales de extractos.

## 5. Estados separados

La implementación debe mantener estado de correspondencia y estado de fondos sin confundirlos:

| Estado | Significado |
|---|---|
| \`pending\` | movimiento local o externo aún sin contraparte identificada |
| \`reconciled\` | movimiento local y externo emparejados por identidad, importe y moneda, sin diferencia pendiente |
| \`observed\` | diferencia, referencia duplicada, parcial, retraso fuera de ventana o movimiento sin correspondencia |
| \`settled\` | movimiento de fondos confirmado con evidencia verificable del proveedor/banco |

\`reconciled\` no equivale necesariamente a \`settled\`: un cobro puede estar confirmado por PSP y todavía estar en tránsito a la cuenta bancaria. La transferencia a socio/médico solo se marca liquidada cuando el débito del pagador y/o crédito del beneficiario está acreditado por extracto o evidencia bancaria verificable.

## 6. Tratamiento de diferencias

- Diferencias de importe: no compensar silenciosamente; abrir observación con importe esperado, observado y diferencia.
- Pagos parciales: registrar cada movimiento como parcial y acumular contra el total esperado sin declarar liquidación total.
- Demoras: mantener pendiente/en tránsito según la fuente y ventana de liquidación contractual; no inferir fecha ni SLA.
- Movimientos huérfanos: mantener observados, sin crear comisiones/honorarios ni asociarlos por proximidad de fecha/importe solamente.
- Duplicados: preservar todos los movimientos externos, identificar el duplicado y evitar contabilizarlo dos veces.
- Lotes de transferencias: permitir un movimiento bancario agregado que liquide varias comisiones/honorarios, con asignación verificable de cada componente al lote y suma exacta.
- Refunds y chargebacks: no recrearlos en Día 7; conciliar los IDs/estados ya originados en Día 6 con el cobro original y sus reversos.
- Diferencias de fees/retenciones: separar bruto, fee del proveedor, neto recibido y retenciones, cada uno con fuente de evidencia.

## 7. Responsabilidad y autorización

Pendiente de decisión: rol responsable de importar/cotejar extractos, rol que resuelve observaciones, doble aprobación para marcar liquidado, y permisos para cerrar/reabrir un periodo conciliado. Ningún usuario que solo registra una referencia manual debe poder otorgar el estado \`settled\`.

## 8. Pruebas obligatorias

- Replay independiente AR y BR, sin mezclar monedas, cuentas, credenciales o proveedores.
- Cobro PSP exacto, fee/net exactos y liquidación bancaria posterior.
- Comisión elegible una vez, duplicado por reintento, reversión por refund y payout real.
- Honorario por prestación completada y pago paciente confirmado; rechazo si solo hubo aprobación manual.
- Referencia manual sin extracto: permanece pendiente; DB \`paid\` sin evidencia: no liquidado.
- Pago parcial, demora, monto discrepante, duplicado y movimiento huérfano.
- Un payout bancario en lote distribuido a varias comisiones/honorarios, con suma de control.
- Refund/chargeback: emparejar original + refund + reversión local sin borrar entradas históricas.

## 9. Criterio de cierre

Día 7 solo cierra cuando cada monto está clasificado y trazable por país, moneda y operación: conciliado, observado o pendiente con responsable; y cada importe declarado liquidado tiene evidencia externa verificable. No deben existir diferencias no explicadas ni importes pendientes contados como pagados. El cierre financiero debe producir totales de cobros brutos, fees/retenciones, netos recibidos, refunds, comisiones generadas/revertidas/reportadas/liquidadas, honorarios devengados/reportados/liquidados y fondos pendientes.

## 10. Decisiones aún necesarias antes de programar

1. Nombres exactos de los proveedores, productos y cuentas financieras AR/BR usados para cobros y payouts.
2. Formatos/endpoints de extractos: CSV/XLSX/API, campos, IDs, paginación, zona horaria, moneda y ventanas de settlement.
3. Entidades bancarias/cuentas origen y destino que pueden aparecer en extractos y quién tiene acceso autorizado.
4. Regla de identificación y matching por proveedor, incluyendo lotes y reintentos.
5. Política de diferencias, tolerancias, parciales, demoras, retenciones y contracargos.
6. Roles: operador, aprobador, auditor y responsable del cierre de periodo.
7. Periodicidad/corte contable y conservación de la evidencia original.

**Regla invariable:** ni un estado local \`paid\`, ni un clic de aprobación, ni un número escrito en un campo prueban que el dinero se movió. La evidencia externa conciliada es la condición para \`settled\`.
