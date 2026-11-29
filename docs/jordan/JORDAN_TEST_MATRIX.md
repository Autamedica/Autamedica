# Jordan + Farmacia Express — Matriz de pruebas

**Fecha:** 2026-11-28  
**Uso:** base de pruebas sintéticas en entorno aislado; no correr fixtures SQL de mutación contra producción.

Cada caso debe agregar resultado real, SHA de código, id de run y artefacto. La matriz define lo esperado; no implica que se haya ejecutado.

| ID | País | Entrada | Profesional | Condición | Resultado esperado | Evidencia |
|---|---|---|---|---|---|---|
| JF-001 | AR | QR Jordan activo | Generalista aprobado | heartbeat <90s | elegible para oferta | log + fila offer sintética |
| JF-002 | AR | Directa | Generalista aprobado | heartbeat <90s | mismo preflight que QR antes de checkout | API trace |
| JF-003 | BR | QR Jordan activo | Generalista aprobado | heartbeat vencido + destino FCM registrado no vacío | elegible; push se intenta; oferta vence si no acepta | test predicado + resultado push + expiración |
| JF-004 | BR | Directa | Generalista aprobado | heartbeat vigente + FCM vacío | elegible según regla congelada; la entrega alternativa debe ser observable | matcher + fallback |
| JF-005 | AR/BR | QR/directa | Médico | heartbeat vencido y FCM vacío/nulo | no elegible para nueva oferta | HTTP/result code + no offer |
| JF-006 | AR/BR | QR/directa | Especialista | opt-in ausente | no elegible para oferta de especialista | DB fixture + matcher |
| JF-007 | AR/BR | QR/directa | Especialista | opt-in activo, matrícula aprobada | elegible en tier permitido | audit config + offer |
| JF-008 | AR/BR | QR | — | partner/kiosk inexistente o inactivo | rechazar intake, sin crear pago/solicitud | HTTP + DB no row |
| JF-009 | AR/BR | QR y directa | — | capacidad cero | bloquear checkout antes del cobro | API trace + no provider call |
| JF-010 | AR/BR | directa | — | sin referencia comercial | aplicar mismo preflight que QR | API trace |
| JF-011 | AR | QR/directa | — | pago confirmado normal | activar matcher solo con evidencia PSP | webhook + PSP readback + DB |
| JF-012 | BR | QR/directa | — | webhook duplicado | una transición y una única asignación/contabilidad | event IDs + unique rows |
| JF-013 | AR/BR | QR/directa | — | pago llega luego de expiración | crear decisión de reabrir o reembolsar; no despachar ciegamente | approval + provider evidence |
| JF-014 | AR/BR | QR/directa | — | pago rechazado/cancelado | no despachar ni generar honorarios/comisión | PSP + ledger |
| JF-015 | BR | QR/directa | — | reembolso total o parcial | proveedor confirma; estado local y comisión reversada | refund provider id + reconcile |
| JF-016 | AR | QR/directa | — | reembolso aplicable | broker AR soporta acción refund o flujo documentado equivalente | provider refund id + reconcile |
| JF-017 | AR/BR | QR/directa | — | reembolso repetido/webhook duplicado | no duplicar devolución ni reversión | idempotency key + ledger |
| JF-018 | AR/BR | QR/directa | — | pago autorizado pero respuesta HTTP perdida | reconciliar por external_reference; no segunda preferencia/cobro | PSP search + payment row |
| JF-019 | AR/BR | QR/directa | — | sesión creada dos veces/concurrencia | una sesión activa por request; token anterior inválido | concurrency test |
| JF-020 | AR/BR | Web | Paciente invitado | DNI/CPF + teléfono correctos | recuperación de la solicitud propia; no PII de otra | response schema + access tests |
| JF-021 | AR/BR | Web | Invitado | combinación incorrecta o inexistente | respuesta genérica indistinguible | status/body/timing sampling |
| JF-022 | AR/BR | Web | Invitado | intentos excesivos/distribuidos | rate limit, sin enumeración ni abuso | 429/rate-limit counters |
| JF-023 | AR/BR | Android | Invitado | proceso muerto/reinicio | restaurar misma solicitud desde Keystore, no otra cuenta/sala | Android UI test + encrypted prefs |
| JF-024 | AR/BR | Android | Invitado | token expirado, revocado, incorrecto | denegar; limpiar credencial insegura | API negative + device state |
| JF-025 | AR/BR | Web/Android | Paciente | llamada completada | documento final del proveedor, firmado y consultable | provider ref + PDF/hash + verification result |
| JF-026 | AR | Web/Android | Paciente | proveedor Farmalink/CUIR | receta AR final y trazable; contrato AR intacto | provider response + signed artifact |
| JF-027 | BR | Web/Android | Paciente | Memed/ICP-Brasil | documento BR final válido; contrato BR intacto | provider response + signature verification |
| JF-028 | AR/BR | Web/Android | Paciente/médico | país cruzado | rechazo por mismatch sin acceso ni asignación | SQL isolation test |
| JF-029 | AR/BR | Web/Android | — | pago/ledger | suma PSP, fee doctor, comisión, reversos concilian | conciliación por IDs no por PII |
| JF-030 | AR/BR | Web/Android | — | cierre total | no activar comercial hasta todos los casos críticos aprobados | acta GO + run/artifacts |
| JF-031 | AR/BR | QR de acrílico activo | — | token opaco registrado para farmacia A / etiqueta mostrador 1 | resolver SHA-256 en servidor y atribuir solicitud al QR y farmacia correctos | QR registry + dispatch row |
| JF-032 | AR/BR | QR desconocido o revocado | — | token no registrado o revocado | rechazar antes de crear solicitud o checkout | HTTP + ausencia de filas |
| JF-033 | AR/BR | Dos QR distintos de la misma farmacia | — | acrílico mostrador y acrílico entrada | mantener IDs separados y métricas/conversiones por pieza | scan events + dispatch IDs |
| JF-034 | AR/BR | Acceso directo | — | sin QR | permitir consulta sin atribución comercial | HTTP + request sin QR/referral |
| JF-035 | AR/BR | QR manipulado | — | `qr_source` o `pharmacyId` no respaldados por registro | no conceder atribución solo por texto/ID cliente | API test + no attributed request |
| JF-036 | AR/BR | QR activo | — | flujo completo | scan → solicitud → pago PSP confirmado → consulta completada conserva mismo QR | joins por QR ID + ledger |
| JF-037 | AR/BR | QR activo escaneado desde celular personal | — | no existe kiosco ni device fingerprint | permitir ingreso y atribuir por QR sin registrar dispositivo | E2E + ausencia de fingerprint |
| JF-038 | AR/BR | QR/referral repetido | Paciente sintético | mismo país + mismo CPF/DNI normalizado + mismo teléfono normalizado | una sola elegibilidad de primera visita/comisión por clave compuesta | trigger + ledger idempotente |
| JF-039 | AR/BR | QR/referral | Paciente sintético | mismo documento, teléfono distinto | evaluar como clave compuesta distinta; no deduplicar por documento aislado | test SQL del trigger |
| JF-040 | AR/BR | QR/referral | Paciente sintético | mismo teléfono, documento distinto | evaluar como clave compuesta distinta; no deduplicar por teléfono aislado | test SQL del trigger |
| JF-041 | AR/BR | QR/directa | Generalista aprobado | heartbeat vigente; FCM ausente o en blanco | elegible para nueva oferta | test del predicado y matcher |
| JF-042 | AR/BR | QR/directa | Generalista aprobado | heartbeat vencido; destino FCM registrado no vacío | elegible para nueva oferta; el envío es best-effort | test del predicado, fila offer y resultado push |
| JF-043 | AR/BR | QR/directa | Generalista aprobado | heartbeat vencido y FCM ausente/en blanco | no elegible; no crear oferta, mantener request en cola | test negativo helper + matcher |
| JF-044 | AR/BR | QR/directa | Generalista aprobado | oferta ya emitida; luego desaparece señal de presencia | claim permitido solo si oferta sigue pendiente/vigente y se conservan guards clínicos, país, tier y ocupación | test de aceptación sintético |
| JF-045 | AR/BR | QR/directa | Médico | ocupado o con otra oferta pendiente vigente | excluir del matcher y de capacidad | test de concurrencia + capacidad |

## Casos especiales obligatorios

- Médico con heartbeat vencido y FCM registrado no vacío.
- Médico con FCM vacío y heartbeat vigente.
- Médico sin ambos indicadores.
- Especialista que no participó expresamente.
- QR con socio o farmacia inexistente/inactivo.
- Acceso directo sin farmacia.
- Pago confirmado tras expiración.
- Webhook duplicado.
- Reembolso repetido.
- Aprobación administrativa sin PSP confirmado.
- Recuperación sin sesión previa.
- Consulta completada sin documento final.
- Documento final sin firma verificable.
- Saldo contable sin reconciliación del PSP.

## Reglas de ejecución

- Usar identidades, pagos, teléfonos y documentos sintéticos.
- Prohibido crear recetas/atestados reales para simular desarrollo.
- Los tests de SQL deben correr en DB local descartable o staging reconstruido y aislado.
- Proveedor no disponible o sin ambiente TEST = BLOCKED, no PASS.
- Un test que solo comprueba código/SQL no prueba FCM, PSP, firma, PDF o entrega de documento.
- Adjuntar logs redacted, request IDs y respuestas proveedor sin tokens ni PII.

| JF-057 | AR/BR | Acceso directo | — | capacidad cero | bloquear antes de insertar solicitud, sin atribución | API trace + no request/payment |
| JF-058 | AR/BR | QR registrado | — | token válido y farmacia activa | persistir QR ID y farmacia resueltos en servidor | request row + registry join |
| JF-059 | AR/BR | QR registrado | — | token desconocido/revocado | no crear solicitud ni pago | HTTP + ausencia de filas |
| JF-060 | AR/BR | QR registrado | — | checkout nuevo | copiar mismo QR ID desde solicitud a payment | request/payment join |
| JF-061 | AR/BR | Acceso directo | — | cliente envía pharmacyId sin QR | permitir intake sin atribución de farmacia/QR | request row con QR/farmacia null |
| JF-062 | AR/BR | QR de acrílico | — | QR revocado entre solicitud y pago | no reescribir atribución histórica; checkout conserva el ID original | request/payment join |

| JF-063 | BR/Jordan | QR individual activo | — | pago aprobado por Mercado Pago MLB | una confirmación verificada y una sola imputación financiera | webhook firmado + GET PSP + event y ledger |
| JF-064 | BR/Jordan | QR individual activo | — | webhook repetido con mismo payment ID, estado y date_last_updated | una sola transición PSP y un solo conjunto de asientos | idempotency_key + conteo de ledger |
| JF-065 | BR/Jordan | Webhook | — | firma ausente o inválida | HTTP 401; ningún cambio financiero | firma HMAC + conteo previo/posterior |
| JF-066 | BR/Jordan | QR individual activo | — | importe o moneda distintos de la tarifa activa | under_review; sin asignación ni comisión | evento anomaly + request sin activar |
| JF-067 | BR/Jordan | QR individual activo | — | aprobación PSP posterior a solicitud expired/cancelled | under_review; nunca reabrir ni asignar automáticamente | PSP date_approved + request terminal |
| JF-068 | BR/Jordan | QR individual activo | — | dos payment IDs aprobados para una solicitud | preservar el pago original, marcar revisión y bloquear doble distribución | dos eventos PSP + un ledger base + review_required |
| JF-069 | BR/Jordan | QR individual activo | — | external_reference o metadata apunta a otra solicitud | rechazar asociación y enviar a revisión | provider evidence + referencia local |
| JF-070 | BR/Jordan | QR/directa | — | proveedor devuelve rejected/cancelled | no activar matcher, honorario ni comisión | payment state + ausencia de ledger de distribución |
| JF-071 | BR/Jordan | Finance Admin | Admin | aprobación manual sin confirmación PSP MLB | rechazar; no producir aprobación ni ledger | endpoint negativo + guard DB |
| JF-072 | BR/Jordan | Acceso directo o QR inválido | — | sin QR individual activo y válido | no generar comisión comercial | ausencia de comisión + ledger sin partner |
| JF-073 | BR/Jordan | QR individual activo | Médico | pago aprobado y consulta aún no completada | honorario reservado; no liquidado ni pagado | ledger doctor_fee_reserved + doctor_earnings posterior |
| JF-074 | BR/Jordan | Checkout pendiente | — | Mercado Pago no disponible / timeout de consulta | conservar pending; no inferir aprobación | status local + ausencia de PSP evidence |
| JF-075 | BR/Jordan | QR individual activo | — | pago aprobado después del vencimiento | registrar bajo revisión; no asignar médico | event under_review + no offer |
| JF-076 | BR/Jordan | Webhook + polling concurrentes | — | misma transacción observada por dos workers | una confirmación, una comisión y un ledger base | locks por solicitud/pago + unique idempotency keys |
| JF-077 | BR/Jordan | Mercado Pago MLB | — | collector_id no coincide con users/me o cuenta no es BR/MLB | under_review; no distribuir importes | seller ID + country_id/site_id |
| JF-078 | BR/Jordan | Pago aprobado | — | provider_fee_details disponibles | registrar costo PSP y margen neto real sin alterar gross margin | fee_details + ledger fee/net |
| JF-079 | BR/Jordan | Pago aprobado | — | proveedor no informa fee/net received | no inventar costo; dejar margen neto sin determinar | provider_fee_minor NULL + gross ledger only |
| JF-080 | BR/Jordan | Mercado Pago refund/chargeback | — | proveedor informa devolución o chargeback | mantener bajo revisión hasta flujo idempotente del Día 6; no borrar historia | PSP evidence + review_required |

| JF-081 | BR/Jordan | Finance Admin | Admin | administrador informa referência de transferência da comissão | registrar declaração `pending_reconciliation`; comissão continua `eligible`; não gerar asento `commercial_commission_settled` | evento `payout_reference_reported` + ledger `commercial_commission_payout_reported`; status original intacto |
| JF-082 | BR/Jordan | Finance Admin / payout | Admin | administrador informa referência de transferência médica | registrar declaração `pending_reconciliation`; não cambiar `doctor_earnings.status` ni escribir `doctor_fee_settled` | evento `payout_reference_reported` + ledger `doctor_fee_payout_reported` |
| JF-083 | BR/Jordan | Mercado Pago fee data | — | PSP informa fee/net igual a zero | gravar fee conhecido R$0 e margem líquida R$29/R$0 conforme tarifa, sem mostrar “não informado” | PSP fee_details/net_received + asientos fee/net con importe cero |
| JF-084 | BR/Jordan | Pago PSP aprobado + tarifa incoherente | — | fee médico + comisión exceden el cobro | dejar `under_review` antes de activar matcher; no emitir oferta | asignación financiera antes de `approved` y sin oferta médica |
| JF-085 | BR/Jordan | Pago existente marcado para revisión | — | FCM/reactivación de cola invoca matcher | no crear nueva oferta; permitir continuidad de consulta ya asignada | matcher exige `review_required=false` |
| JF-086 | BR/Jordan | Finance Admin | Admin | referencia manual de transferencia de comisión | registrar solo `pending_reconciliation`; comisión sigue `eligible`; sin asiento `commercial_commission_settled` | ledger `commercial_commission_payout_reported`; estado original intacto |
| JF-087 | BR/Jordan | Admin payouts | Admin | referencia manual de transferencia médica | registrar solo `pending_reconciliation`; `doctor_earnings.status` no se cambia a `paid` | ledger `doctor_fee_payout_reported`; sin asiento settled |
| JF-088 | BR/Jordan | Finance Admin | Admin | DB indica paid o existe referencia manual sin extracto externo | mostrar como reportado/no verificado; nunca sumar a liquidado | falta de match bancario/PSP mantiene settlement_verified=false |

| JF-089 | AR | Extracto PSP MLA | Admin | lote con cuenta y SHA-256 | registrar manifiesto idempotente; nunca mezclar con BRL/MLB | batch + country/site/currency |
| JF-090 | BR | Extracto PSP MLB | Admin | lote con cuenta y SHA-256 | registrar manifiesto idempotente; nunca mezclar con ARS/MLA | batch + country/site/currency |
| JF-091 | AR/BR | Extracto bancario | Admin | movimiento de transferencia de salida | conservar movimiento inmutable y exigir asignación exacta | movement id + source SHA |
| JF-092 | AR/BR | Ingesta repetida | Admin | mismo batch + external movement ID + mismo payload | idempotente; no duplicar movimiento | unique batch/external movement ID |
| JF-093 | AR/BR | Ingesta repetida | Admin | mismo ID externo con importe/moneda/tipo distintos | rechazar reutilización conflictiva | RPC error + un solo movimiento original |
| JF-094 | AR/BR | Cobro paciente | Admin | payment ID, importe y moneda exactos | reconciled; no settled por confirmación PSP | provider statement + local payment |
| JF-095 | AR/BR | Comisión/honorario | Admin | transferencia bancaria parcial | mantener pending hasta cubrir obligación completa | allocations + status view |
| JF-096 | AR/BR | Comisión/honorario | Admin | un débito bancario agrupado distribuido en varias obligaciones | settled solo si suma de asignaciones = débito y cada obligación queda cubierta | batch statement + allocation sum |
| JF-097 | AR/BR | Comisión/honorario | Admin | transferencia excede obligación o movimiento | observed; nunca settled | derived status + mismatch |
| JF-098 | AR/BR | Honorario médico | Admin | servicio incompleto o sin pago PSP real | rechazar conciliación de honorario | completed service + verified patient payment |
| JF-099 | AR/BR | Cobro | Admin | referencia manual/placeholder sin ID PSP real | no reconciliar como cobro PSP | provider payment identity guard |
| JF-100 | AR/BR | Seguridad | — | anon/authenticated intenta leer/escribir o ejecutar RPC D7 | denegar; solo service_role con endpoint admin | ACL + RLS contract |
