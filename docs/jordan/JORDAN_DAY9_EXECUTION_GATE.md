# Jordan + Farmacia Express — Gate de ejecución E2E (Días 9 y 10)

**Corte de auditoría:** 2026-11-29 (America/Sao_Paulo)  
**Estado del gate:** BLOCKED / NOT READY  
**Propósito:** convertir el alcance conjunto de los días 9–10 en una aceptación verificable, sin confundir código, mocks, homologación parcial o configuración con una prestación clínica real.

## 1. Decisión de alcance

Se separan los dos días por superficie de cliente, manteniendo los dos países en cada jornada:

- **Día 9 — E2E Web AR + BR:** recorrido completo del paciente y del médico desde Web, incluyendo pago TEST, despacho, FCM real, claim, videollamada SFU y documento final del proveedor correspondiente.
- **Día 10 — E2E Android AR + BR:** repetir el recorrido en Android, verificar recuperación/restauración de la sesión, handoff al proveedor cuando aplique, entrega del documento y paridad funcional respecto de Web.

Esta separación es una organización operativa del trabajo; no rebaja el requisito de probar los dos países ni autoriza declarar GO al terminar solo uno de los días.

## 2. Estado de la cadena de integración al corte

| Tramo | PR / rama observada | Estado observado | Decisión para la cadena |
|---|---|---|---|
| Día 1 | #921 / documentación | Integrado en main | Mantener como baseline |
| Día 2 | #922 / presencia heartbeat O FCM | Integrado en main (8be8b8c6) | Base vigente |
| Día 3 | #924 / feat/jordan-day-3-fcm-concurrency-2026-11-28 | PR abierto | Integrar y validar antes de D4 |
| Día 4 | #926 / feat/jordan-day-4-rebased-on-day3-2026-11-29 | PR abierto; rama rebasada que contiene D3 + D4 | Preferir esta cadena corregida; no sustituirla por el #923 obsoleto |
| Día 5 | #927 / feat/jordan-day-5-accounting-ledger-corrected-2026-11-29 | PR abierto | Base financiera que debe conservarse |
| Día 6 | #929 / feat/jordan-day-6-refunds-ledger-stack-2026-11-29 | PR abierto | Depende de D5 |
| Día 7 | #928 / feat/jordan-day-5-financial-ledger-2026-11-29 | PR abierto, combina D5 alternativo + D7 | **No integrar completo**; extraer y adaptar únicamente D7 |
| Día 8 | #931 / feat/jordan-day-8-secure-guest-recovery-2026-11-29 | PR abierto, apilado sobre D6 | Revalidar/rebasar después de insertar D7 en la cadena |

El estado se verificó contra GitHub al corte indicado. Un PR abierto, una rama avanzada o un replay de una rama distinta no equivalen a integración ni a DONE.

## 3. Corrección obligatoria de D3–D8

### 3.1 Secuencia de integración

1. Integrar D3 sobre el main vigente (#924 o la rama consolidada de D3+D4, según la revisión final de #926).
2. Integrar D4 desde la rama rebasada sobre D3 (#926); conservar el QR opaco por acrílico y el preflight server-side universal.
3. Integrar D5 corregido (#927), sin recuperar el ledger alternativo del #928.
4. Integrar D6 (#929) sobre el ledger del #927.
5. Portar D7 como cambio independiente sobre la estructura financiera de D5+D6.
6. Integrar D8 (#931) sobre el resultado que ya incluya D7, o reconstruir su rama sobre ese HEAD y repetir todos los checks.
7. Ejecutar replay completo y CI en un único HEAD resultante. Registrar el SHA exacto y los runs.

La elección entre integrar primero #924 y después #926, o usar la rama consolidada #926 que ya contiene D3, debe resolverse revisando el base/head real del PR y evitando incorporar dos veces los mismos commits/migraciones. No retargetear ramas a main por conveniencia sin comparar el diff.

### 3.2 Bloqueo específico del PR #928

El #928 no es una extensión limpia de D7. Contiene una implementación alternativa de D5 y una migración de ledger que compite con la versión corregida del #927.

Se verificaron estos nombres:

- D5 corregido (#927): 20261129090000_jordan_financial_ledger_and_composite_referral_key.sql y 20261129090500_jordan_financial_ledger_posting_hooks.sql.
- D5 alternativo dentro de #928: 20261129090000_jordan_payment_event_financial_ledger.sql.
- D7 dentro de #928: 20261129120000_jordan_day7_reconciliation_engine.sql.
- D8 dentro de #931: 20261129120000_guest_recovery_distributed_rate_limits.sql.

Hay **dos colisiones de versión de migración**:

1. 20261129090000: D5 corregido y D5 alternativo usan el mismo prefijo de versión.
2. 20261129120000: D7 y D8 usan el mismo prefijo de versión.

No integrar #928 completo ni renombrar archivos de forma cosmética. La reparación requerida es:

- extraer del #928 únicamente la funcionalidad propia de conciliación D7;
- adaptar su SQL, endpoint, contratos y documentación al modelo financiero real de #927/#929;
- eliminar toda dependencia de la migración/ledger D5 alternativo;
- asignar a D7 una versión única posterior a D6 y anterior a D8 (por ejemplo, 20261129110000_jordan_day7_reconciliation_engine.sql, si sigue libre en el historial de la rama);
- conservar D8 con una versión posterior y única;
- comprobar que la ingesta/conciliación reconoce los estados e importes que realmente produce D6, incluidos refund parcial, refund total y chargeback, sin inventar importes ni declarar liquidación por referencia manual;
- ejecutar replay desde cero y pruebas de contrato sobre la secuencia completa.

Además de las colisiones de versión, hay dos incompatibilidades funcionales que impiden una extracción mecánica:

- La función D7 consulta provider_verified_at, provider_seller_id y review_required en pharmacy_dispatch_payments. Esos campos aparecen en la migración D5 alternativa de #928, pero no son creados por las dos migraciones canónicas de D5 en #927. Al excluir el D5 alternativo, D7 queda sin ese contrato de columnas y sin la prueba de read-back de vendedor que su predicate BR exige. Hay que adaptar D7 al modelo canónico o portar explícitamente la evidencia y sus safeguards al D5 canónico, con pruebas. No basta con añadir columnas vacías.
- La rama dispatch_refund de D7 busca un payment por ID, exige status='refunded' y compara la asignación con el importe íntegro original. Al mismo tiempo acepta movement_type='chargeback'. Eso no representa un refund parcial y mezcla chargeback con refund. D7 debe vincular la operación de devolución real creada por D6, conciliar el importe devuelto efectivo y tratar chargeback como entidad/estado distinto, con monto obtenido del read-back del caso externo. No inferir el monto del estado.

El motor D7 no se considera integrado por el hecho de que exista en #928. La rama alternativa también requiere revisión de compatibilidad de tablas, RPC y endpoint antes de portar el delta. Estos dos puntos son bloqueantes de comportamiento y datos, además de los conflictos de migración.

### 3.3 Gate de integración previo al Día 9

No iniciar los E2E clínicos hasta que se cumplan todos:

- D3, D4, D5, D6, D7 y D8 integrados en main mediante PR revisados.
- Migraciones con versiones únicas; replay completo desde una DB local descartable.
- CI obligatoria, typecheck, build, lint, pruebas Web, Deno, contratos SQL, RLS/ACL y regresiones aplicables en el mismo SHA.
- Los contratos de QR, pagos, reembolsos, conciliación y recuperación se ejecutan sobre esa misma cadena.
- Revisión de seguridad y de los diffs combinados; sin revocaciones ACL ni cambios RLS amplios para silenciar advertencias.
- Ambiente QA dedicado, con Supabase y secretos de proveedor aislados de producción. Staging divergente no es un destino válido para Gen2.
- Credenciales/cuentas TEST y responsables externos nominados para MLA, MLB, FCM, SFU, Farmalink y Memed.
- Capacidad de identificar un médico QA por país y dispositivo real para probar recepción/aceptación. Un token FCM almacenado no basta.

Si una dependencia externa no está disponible, el resultado de esa pista es BLOCKED. No se sustituye con mocks ni se retrasa la etiqueta del bloqueo.

## 4. Día 9 — E2E Web Argentina y Brasil

Ejecutar cada país como una pista aislada y con datos sintéticos. No reutilizar identidad, credenciales, pagos, documentos ni referencias entre AR y BR.

Por país, el recorrido debe cubrir:

1. Entrada por QR individual registrado y, por separado, acceso directo sin atribución.
2. Preflight server-side de capacidad antes de crear solicitud o checkout.
3. Checkout en cuenta TEST del rail correcto: MLA/ARS para AR y MLB/BRL para BR.
4. Confirmación por webhook y read-back del PSP; una redirección del navegador no es comprobante de pago.
5. Matcher del mismo país, una oferta vigente y única, push FCM real y evidencia del dispositivo receptor.
6. Claim autenticado del médico antes del vencimiento.
7. Creación/enlace de sala y participante; paciente y médico ingresan a Cloudflare Calls/SFU, intercambian media, prueban reconexión y terminan la sesión.
8. Emisión del documento mediante el proveedor correcto.
9. Comprobación de referencia externa, documento final, integridad, firma aplicable y disponibilidad segura para el paciente.

### Evidencia clínica y documental

| País | Proveedor | Evidencia mínima |
|---|---|---|
| Argentina | Farmalink / CUIR | Respuesta real TEST correlacionada, número/identificador oficial confirmado, receta final obtenida del proveedor, CUIR verificable y descarga privada del paciente |
| Brasil | Memed / ICP-Brasil | Documento real de homologación/proveedor, ID externo, PDF final y verificación de firma aplicable (incluida ICP-Brasil/ITI cuando corresponda), además de entrega segura |

Una emisión que terminó en timeout y sin identificador confirmado no se repite a ciegas. Primero se concilia con el proveedor. Un PDF local, un QR generado internamente, una URL no validada o un estado signed=true no sustituyen la evidencia documental requerida.

## 5. Día 10 — E2E Android y paridad

Repetir el recorrido AR y BR desde Android, manteniendo los mismos límites de aislamiento y proveedor TEST.

Controles adicionales:

- QR de acrílico y acceso directo desde el dispositivo.
- Recuperación sin OTP conforme al contrato vigente; país explícito y aislamiento AR/BR.
- Muerte del proceso, reinicio y restauración de la misma solicitud desde Keystore/SecurePreferences.
- Un token expirado, revocado o incorrecto no permite restaurar una solicitud no elegible.
- Checkout pendiente no abre la llamada; solo la confirmación PSP válida permite continuar.
- Oferta expirada, claim concurrente o solicitud de otro país no permite entrar a una sala incorrecta.
- Handoff móvil de Memed por el camino oficial, sin fallback de firma interno en Brasil.
- Historial/descarga del documento de proveedor visible para el paciente correcto.
- Ejecutar pruebas Web/Android por separado; la aprobación de una plataforma no aprueba la otra.

No modificar apps/android/ ni versionCode como parte de la preparación documental. Los defectos Android descubiertos se registran en un PR independiente y se someten a su propia revisión/CI.

## 6. Evidencia obligatoria por ejecución

Para cada pista país/plataforma se debe adjuntar:

| Campo | Evidencia |
|---|---|
| Código | SHA exacto integrado |
| Ejecución | GitHub Actions run ID y jobs |
| Ambiente | identificador QA y prueba de aislamiento, sin secretos |
| Paciente / médico | IDs sintéticos |
| Solicitud | dispatch request ID |
| QR | ID del registro QR o constancia de acceso directo |
| Pago | ID externo, moneda, importe y read-back PSP |
| FCM | ID de oferta, resultado del proveedor y confirmación observada en dispositivo |
| Claim | médico QA, offer ID y timestamp |
| SFU | session/room/participant IDs y resultado de media/reconexión |
| Documento | provider ID, CUIR o ID Memed, PDF final y hash SHA-256 |
| Firma | resultado de verificación criptográfica/proveedor |
| Entrega | comprobación de acceso autenticado del paciente |
| Finanzas | referencias a eventos/ledger y conciliación por IDs |
| Resultado | PASS / FAIL / BLOCKED y motivo |

Los logs se adjuntan redactados, sin PII, tokens, API keys, secretos, contenido clínico ni credenciales.

## 7. Condiciones de PASS, BLOCKED y GO

- **PASS técnico por pista:** recorrido completo ejecutado en el proveedor/ambiente TEST real, evidencia completa adjunta y regresiones de esa pista aprobadas.
- **BLOCKED:** falta credencial, homologación, médico/dispositivo QA, capacidad, proveedor, documento verificable o artefacto. No equivale a PASS.
- **FAIL:** el proveedor/flujo respondió pero el resultado incumplió una regla funcional, clínica, jurisdiccional, financiera o de seguridad.
- **Día 9 DONE:** Web AR y Web BR PASS.
- **Día 10 DONE:** Android AR y Android BR PASS, además de paridad y regresiones.
- **GO comercial:** decisión posterior e independiente, únicamente después de ambos días, conciliación financiera AR/BR, revisión de seguridad y autorización operativa explícita. Esta especificación no cambia switches ni activa producción.

## 8. Prohibiciones durante Días 9–10

- No probar pagos, ofertas, llamadas ni documentos sintéticos contra producción.
- No usar Preview para checkout hasta demostrar aislamiento de DB y PSP TEST.
- No activar masivamente MEMED_RX_ENABLED ni cambiar switches productivos para forzar una prueba.
- No modificar Farmalink/CUIR, Memed/ICP-Brasil, contratos de firma ni gobernanza de proveedores.
- No tratar mocks, tests unitarios, simuladores, respuestas HTTP aisladas ni PDFs DEMO como E2E.
- No asignar médico, iniciar llamada o emitir documento ante pago no confirmado.
- No declarar entrega o firma por un estado local sin read-back/verificación externa.
- No habilitar GO comercial porque CI esté verde.

## 9. Dictamen al corte

**DÍA 9 = BLOCKED / NOT READY.** La especificación de ejecución queda definida, pero faltan la integración completa D3–D8 (con D7 extraído y las colisiones de migración corregidas), el ambiente aislado y las pruebas reales de proveedor.

La documentación abre el gate de aceptación; no simula ejecución ni cambia el estado de producción.
