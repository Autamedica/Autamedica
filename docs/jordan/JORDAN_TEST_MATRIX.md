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
| JF-031 | AR/BR | QR de acrílico activo | — | token registrado para farmacia A / etiqueta mostrador 1 | resolver servidor y atribuir solicitud al QR y farmacia correctos | QR registry + dispatch row |
| JF-032 | AR/BR | QR desconocido o revocado | — | token inválido/inactivo | rechazar antes de crear solicitud o checkout | HTTP + ausencia de filas |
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
| JF-046 | AR/BR | Android/Web | Médico de guardia | registra un FCM nuevo con heartbeat vencido y solicitud de su país en cola | el trigger despierta la cola y el matcher emite una única oferta de 30s | SQL behavior + row offer sintética |
| JF-047 | AR/BR | Android/Web | Médico de guardia | rota el token mientras conserva guardia y la oferta anterior expiró/cerró | reintenta el wake-up del mismo país; no duplica la oferta anterior | SQL behavior + IDs de oferta |
| JF-048 | AR/BR | Android/Web | Médico de guardia | token vacío, eliminado o idéntico al ya guardado | no genera oferta ni reintento extra; no retira una oferta viva | trigger contract + SQL negative |
| JF-049 | AR/BR | Edge FCM | Médico | Firebase devuelve UNREGISTERED | limpia únicamente el token que originó el envío | unit test + update condicionado por token |
| JF-050 | AR/BR | Edge FCM | Médico | el token cambia durante el envío fallido | la limpieza condicional preserva el token renovado | test de carrera del helper + DB filter |
| JF-051 | AR/BR | Edge FCM | Médico | Firebase responde 429, 5xx o error de red/credenciales | clasificar transitorio/permanente según proveedor; nunca borrar token | Deno tests + provider code redacted |
| JF-052 | AR | Matcher | Un médico y dos solicitudes | dos sesiones Postgres simultáneas intentan seleccionar al mismo médico | una sola oferta pending global para ese médico; la otra solicitud sigue en cola | script Python con dos sesiones y barrera |
| JF-053 | AR | Claim RPC | Dos procesos del mismo médico | dos sesiones reclaman simultáneamente la misma oferta | una sola aceptación, llamada e invitación | script Python con dos sesiones paralelas + DB readback |
| JF-054 | AR/BR | Matcher | Médico AR | solicitudes AR y BR simultáneas | el médico AR nunca recibe oferta BR | SQL behavior + test paralelo local |
| JF-055 | AR/BR | Cola | Médico | oferta rechazada o expirada | liberar la oferta y avanzar al siguiente candidato, respetando una sola oferta activa | expirador/matcher + test de cola |
| JF-056 | AR/BR | Matcher | Médico ocupado | `current_active_request_id` no nulo o claim concurrente ya asignado | no crear una segunda oferta ni asignación | lock contract + test paralelo local |
| JF-057 | AR/BR | Acceso directo | — | capacidad cero | bloquear antes de insertar solicitud, sin atribución | API trace + no request/payment |
| JF-058 | AR/BR | QR registrado | — | token válido y farmacia activa | persistir QR ID y farmacia resueltos en servidor | request row + registry join |
| JF-059 | AR/BR | QR registrado | — | token desconocido/revocado | no crear solicitud ni pago | HTTP + ausencia de filas |
| JF-060 | AR/BR | QR registrado | — | checkout nuevo | copiar mismo QR ID desde solicitud a payment | request/payment join |
| JF-061 | AR/BR | Acceso directo | — | cliente envía pharmacyId sin QR | permitir intake sin atribución de farmacia/QR | request row con QR/farmacia null |
| JF-062 | AR/BR | QR de acrílico | — | QR revocado entre solicitud y pago | no reescribir atribución histórica; checkout conserva el ID original | request/payment join |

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
