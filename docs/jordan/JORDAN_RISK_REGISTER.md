# Jordan + Farmacia Express — Registro de riesgos

**Fecha de corte:** 2026-11-28  
**Estado:** **Día 1 OPEN / READY FOR DAY 2**.  
**Lanzamiento comercial:** **NO-GO** hasta completar E2E AR/BR, verificación documental y conciliación PSP.  
**DRI/coordinación del plan:** `@ecucondorSA`. Los responsables externos de cada proveedor todavía deben individualizarse.

| ID | Riesgo / hecho | Evidencia y evaluación objetiva | Severidad | Acción / día | DRI | Bloquea |
|---|---|---|---|---|---|---|
| JR-001 | Switches productivos de despacho, checkout, Jordan y MP/Pix están encendidos sin E2E integral acreditado | Lectura de `platform_operational_switches`; configuración no prueba flujo funcional, pero habilita operacionalmente el camino | CRÍTICO | Mantener decisión ejecutiva/rollout separada; no cambiar flags en Día 1. Revisar control de exposición antes de GO | `@ecucondorSA` | Lanzamiento/operación |
| JR-002 | Staging no tiene paridad de esquema ni migraciones con producción | Prod 387; staging 227; 175 comunes, 212 prod-only, 52 staging-only; faltan `dispatch_offers`, `pharmacy_guest_dispatch_sessions`, `pharmacy_dispatch_pricing_configs`. CI local aislado replay/RLS/backup pasó | ALTO para E2E; mitigado para QA de Día 1 | Definir reconstrucción/QA aislado con diff estructural y sin repair manual antes de E2E (Días 2–9) | `@ecucondorSA` | E2E |
| JR-003 | Predicados de elegibilidad y capacidad no coincidían con la regla congelada | Corregido por PR #922 integrado en main (`8be8b8c6...`): helper común exige guardia y heartbeat <90s O FCM registrado no vacío; matcher y capacidad comparten helper | MITIGADO / falta E2E operativo | Mantener tests del helper; D3 agrega reactivación FCM y tratamiento del proveedor. FCM registrado no prueba entrega (Día 3) | `@ecucondorSA` | E2E FCM |
| JR-004 | Entrada directa omite preflight server-side | `request.ts` preflight solo si QR/referral/pharmacy/kiosk; acceso directo no llama capacidad antes de crear solicitud | ALTO | Igualar preflight de QR y directa antes de solicitud/pago; tests capacidad cero y error RPC (Día 4) | `@ecucondorSA` | Cobro y admisión |
| JR-005 | Tres RPC legacy SECURITY DEFINER son ejecutables por anon | Los tres tienen consumidores Web/Android confirmados y funcionan como capacidad de invitado por UUID opaco; tabla legacy no otorga SELECT directo a anon. No es evidencia automática de fuga | MEDIO / controlado | Preservar contrato vigente; completar inventario de inputs/salidas/UUID, tests negativos y plan de retiro solo cuando migren consumidores (Días 3–4) | `@ecucondorSA` | Revisión de seguridad |
| JR-006 | RPC pública de capacidad SECURITY DEFINER | Devuelve solo entero agregado por país; consumida por Web/Android. El predicado ahora comparte helper con matcher tras PR #922 | MEDIO / controlado | Mantener el contrato agregado; conservar pruebas de país y no divulgación. No revocar el grant público sin migrar sus consumidores | `@ecucondorSA` | Revisión ACL |
| JR-007 | Recuperación Web sin rate limit explícito | Handler devuelve 404 genérico para combinación inexistente/incorrecta, pero no se observa límite explícito IP/dispositivo ni prueba temporal/distribuida | ALTO | Rate limit distribuido, métricas no sensibles, concurrencia, expiración y revocación; sin OTP por regla congelada (Día 8) | `@ecucondorSA` | Recuperación segura |
| JR-008 | Refund AR no implementado en broker ni probado | Broker actual observa create/get/search; el diseño debe usar el payment_id MLA original, clave idempotente, consulta posterior del pago/refunds y ledger solo tras confirmación | CRÍTICO para reembolsos; no bloquea abrir Día 1 | Definir/implementar acción broker y probar con pago TEST MLA; test de reintento/webhook duplicado (Días 5–7) | `@ecucondorSA` + responsable financiero/proveedor por nombrar | Refund AR |
| JR-009 | Refund BR no acreditado E2E | Existe ruta admin para caso de solicitud pagada expirada con idempotency key; read-back PSP, refund TEST y conciliación no probados | ALTO | Probar MLB TEST, estado provider, refund total/parcial y reverso contable (Días 5–7) | `@ecucondorSA` + responsable financiero/proveedor por nombrar | Refund BR |
| JR-010 | Web/Doctors production están detrás de main | Deploy productivo más reciente de ambos apunta a `f6c176b...`; main `4b0a3cca...` está 3 commits adelante. La diferencia incluye gradle Android, test Android y migración Memed certificate drafts | ALTO para release; documentado en Día 1 | Revisar release y desplegar solo por pipeline aprobado desde SHA integrado; no desplegar este PR documental | `@ecucondorSA` | Release |
| JR-011 | Preview Web tiene pagos Jordan habilitados y aislamiento no probado | Variable `ENABLE_JORDAN_PAYMENTS=true`; DB/credenciales PSP de Preview no se verificaron | ALTO antes de checkout QA | No ejecutar checkout en Preview hasta demostrar DB/PSP TEST y secretos por entorno independientes | `@ecucondorSA` | Checkout QA |
| JR-012 | E2E integral clínico no acreditado | Falta pago TEST, FCM/claim real, SFU real y documento final Farmalink/CUIR o Memed/ICP-Brasil | CRÍTICO para GO | Obtener credenciales/ambientes autorizados y ejecutar flujo por país con artefactos verificables (Días 9–10) | `@ecucondorSA` + responsables de proveedor por nombrar | Lanzamiento comercial |
| JR-013 | CPF/DNI + teléfono no prueban identidad certificada | La decisión 4-B acepta ambos datos normalizados como clave operativa compuesta sin verificación externa. La función productiva actual compara documento O teléfono, lo que no coincide con la regla | MEDIO; riesgo aceptado de identificadores autodeclarados y posibles colisiones | Días 5–7: ajustar el trigger a país + documento + teléfono; pruebas de mismo par, mismo documento con teléfono distinto y mismo teléfono con documento distinto. No declarar KYC | `@ecucondorSA` | Deduplicación de comisión y conciliación |
| JR-014 | Advisor señala tablas RLS enabled sin policy | RLS sin policy suele bloquear acceso directo, pero los grants y funciones SECURITY DEFINER requieren verificar acceso efectivo. No presumir filtración por el warning solo | MEDIO | Completar auditoría de grants/owners/definer por tabla y paths efectivos; no abrir policies amplias | `@ecucondorSA` | Hardening seguridad |
| JR-015 | Advisor informa 67 funciones SECURITY DEFINER ejecutables por authenticated | Es un conteo agregado, no dictamen de vulnerabilidad de cada rutina; 4 funciones de farmacia/capacidad fueron revisadas por ACL y consumidores | MEDIO | Inventariar restantes por firma, caller, ownership y contrato; reducir permisos solo con regresión de consumidor | `@ecucondorSA` | Hardening seguridad |
| JR-016 | Protección de contraseñas filtradas deshabilitada | Warning general de Supabase; no relacionado con los defectos del matcher ni con apertura del Día 1 | MEDIO | Plan de seguridad/autenticación independiente y activación controlada | `@ecucondorSA` | Seguridad general |
| JR-017 | Reversión contable puede seguir estado local sin confirmar estado del proveedor | Triggers revierten comisión si payment local pasa a refunded/cancelled/rejected; faltan pruebas parcial/full refund, dispute y conciliación | ALTO | Estado local solo después de reconciliar proveedor; pruebas idempotentes y ledger por operación (Días 5–7) | `@ecucondorSA` + responsable financiero por nombrar | Conciliación |
| JR-018 | Responsables de cada área/proveedor no estaban individualizados | DRI/coordinación de plan asignado a `@ecucondorSA`; no existe evidencia de responsables externos nominados | MEDIO | Designar responsable financiero, FCM/SFU, Farmalink/CUIR y Memed/ICP-Brasil antes de sus pruebas externas | `@ecucondorSA` | E2E externo |

| JR-020 | Reactivación FCM y errores de proveedor aún sin validar en entorno Firebase real | D3 agrega trigger de token nuevo/rotado, clasificación de resultados y limpieza condicional por token exacto; falta replay/CI y prueba en proyecto Firebase/dispositivo QA | ALTO hasta E2E | Ejecutar Deno/SQL tests, revisar PR; después probar en proyecto QA que UNREGISTERED limpia el token exacto y que 429/5xx conservan el destino | `@ecucondorSA` | E2E FCM |
| JR-021 | Concurrencia de matcher/claim aún sin evidencia de sesiones paralelas | D3 agrega índice parcial único, SKIP LOCKED, claim compartido y test local con dos sesiones independientes; prueba aún no ejecutada | ALTO hasta prueba | Pasar replay y `test_dispatch_offer_concurrency.py` contra Supabase local descartable; un solo pending/claim/call/invite | `@ecucondorSA` | Despacho concurrente |
| JR-019 | `qr_source` acepta un código con formato válido sin resolverlo contra un registro por acrílico | `qr-attribution.ts` solo valida patrón; `request.ts` persiste el texto. `pharmacyId` identifica farmacia, no pieza publicitaria. No se encontró registro de QR emitidos por acrílico | ALTO para atribución y métricas | Día 4: registro de QR opaco, individual, revocable; resolución server-side; métricas por QR y persistencia hasta el ledger. Mantener acceso directo y no usar fingerprint/kioscos | `@ecucondorSA` | Atribución comercial |

## Criterio de tratamiento

- Un hallazgo auditado y asignado a un día posterior no impide abrir Día 1, siempre que no se presente como resuelto.
- Los días 2–10 mantienen sus propios criterios técnicos; la apertura de Día 1 no rebaja sus pruebas.
- No cambiar switches, credenciales, ni variables productivas desde este inventario.
- No correr fixtures sintéticos, pagos artificiales, ofertas ni documentos de prueba contra producción.
- No retirar RPC legacy sin migrar los consumidores Web/Android ni abrir policies amplias para silenciar Advisor.
- No tratar un token FCM configurado como evidencia de entrega, ni un heartbeat como prueba de que el médico recibió/aceptó oferta.
- No tratar aprobación manual como pago PSP; no marcar reembolso por estado local sin confirmación del proveedor.
- No confundir documento DEMO/borrador/mock con documento final legalmente emitido y verificable.
- No tocar Farmalink/CUIR, reglas de firma AR, Memed/ICP-Brasil, gobernanza de firma BR ni `versionCode` en Día 1.

## Decisión

**DÍA 1 = OPEN / READY FOR DAY 2.** La línea base, la QA alternativa de CI, el inventario, la matriz, los riesgos y el DRI están documentados. Los riesgos JR-001 a JR-021 no se borran: se mantienen asignados a días y condiciones de salida. **Día 1 no se declara DONE y el lanzamiento comercial sigue NO-GO** hasta cumplir E2E y conciliación de AR y BR.

---

## Actualización de estado — 2026-11-29

La tabla anterior conserva la evidencia histórica del corte 2026-11-28. Esta actualización no borra riesgos: distingue correcciones implementadas en PR/ramas, controles integrados en `main` y pruebas externas que siguen pendientes.

| Riesgo | Estado actualizado | Evidencia / límite que permanece |
|---|---|---|
| JR-001 — switches productivos encendidos | **ABIERTO / CRÍTICO** | La lectura de solo lectura confirma los cuatro switches globales en `true`. No se cambiaron. Configuración habilitada no equivale a GO comercial. |
| JR-002 — staging divergente | **ABIERTO** | La alternativa confiable para replay es CI local descartable; no se autoriza E2E de proveedor sobre staging divergente. |
| JR-003 — matcher/capacidad | **CÓDIGO INTEGRADO / PRODUCCIÓN PENDIENTE** | D2 está integrado en main. La migración `20261128170000` no aparecía aplicada en producción en el último control; helper productivo ausente y capacidad AR/BR = 0. |
| JR-004 — preflight directo | **INTEGRADO EN MAIN** | PR #934 está integrado en `main` con CI completo, Lighthouse, E2E crítico y Migration Replay PASS. El preflight se ejecuta antes de solicitud/checkout tanto en QR como en acceso directo. Sigue siendo fotografía de capacidad, no reserva. |
| JR-007 — rate limit de recuperación | **IMPLEMENTADO EN RAMA D8 / REPLAY PENDIENTE DE HEAD ACTUAL** | PR #937 agrega limitación distribuida por IP, identidad, solicitud y token; digests HMAC, no PII en la tabla. La identidad incluye país + documento + teléfono. PR Validation/Governance PASS; el replay anterior pertenece a un HEAD/base ya reemplazado por la cadena corregida. Pendiente nuevo replay, CI y validar frontera Cloudflare/IP y abuso real. |
| JR-008 / JR-009 — reembolsos AR/BR | **IMPLEMENTADOS EN RAMA D6 / REPLAY PENDIENTE DE HEAD ACTUAL** | PR #936 agrega refund en broker AR/MLA y refund BR/MLB directo, con idempotencia y readback del pago proveedor. La validación del HEAD anterior estuvo contaminada por la migración D5 defectuosa y debe repetirse sobre la cadena corregida. No se ejecutaron refunds TEST/real ni se acredita readback externo. |
| JR-013 — primera adquisición compuesta | **IMPLEMENTADO EN RAMA D5 / REPLAY PASS** | PR #935 introduce país + CPF/DNI + teléfono normalizados como clave. Se retiró un bloque SQL duplicado de la migración y se corrigió el test negativo para verificar SQLSTATE 23514 y que el pago permanezca `pending`; Migration Replay PASS sobre el HEAD actual. No es KYC ni verificación certificada de identidad. Aún no integrado/desplegado en producción. |
| JR-017 — reversión contable | **PARCIAL / GATE FINANCIERO** | D5/D6 agregan ledger y conciliación con PSP antes de cerrar reembolso; refund/chargeback se separan. No tratar un estado local aislado como comprobante de dinero devuelto ni liquidado. La validación bancaria sigue asignada a D7. |
| JR-019 — QR por acrílico | **INTEGRADO EN MAIN** | PR #934 registra QR opaco, individual y revocable; atribución resuelta server-side. E2E crítico y Migration Replay PASS; preflight no reserva capacidad. |
| JR-020 — FCM real | **CÓDIGO D3 INTEGRADO / PRUEBA EXTERNA PENDIENTE** | PR #924 está integrado. Deno/SQL/concurrencia local y CI PASS. No hay evidencia de recepción real en dispositivo Firebase QA; `accepted_by_fcm` no significa entrega. |
| JR-021 — concurrencia | **PRUEBAS LOCALES PASS / E2E PRODUCTIVO PENDIENTE** | D3 incorpora exclusión única y prueba con dos sesiones PostgreSQL independientes en base local descartable. No se extrapola a disponibilidad clínica/productiva sin despliegue y E2E. |
| JR-022 — conciliación de fuente y beneficiario | **IMPLEMENTADO EN RAMA D7; CIERRE BLOQUEADO** | PR #938 exige atestación por cada lote que financia una obligación y coincidencia del beneficiario médico con Pix/CBU/alias registrado. La comisión Jordan queda `observed` porque `commercial_referral_partners` no contiene destino de pago verificable. Sin extractos reales AR/BR no hay liquidación operativa. |
| JR-023 — E2E clínico integral | **ABIERTO / CRÍTICO** | No hay evidencia conjunta de pago PSP TEST, FCM recibido, claim, SFU, documento final Farmalink/CUIR AR o Memed/ICP-Brasil BR y conciliación. GO comercial sigue NO-GO. |

### Estado de absorción de PR

- #924 Día 3: integrado en `main`.
- #918 Simulador de Operaciones Clínicas: integrado en `main`; es infraestructura de pruebas, no prueba E2E productiva.
- #934 Día 4: integrado en `main`.
- #935 D5, #936 D6, #938 D7 y #937 D8: reconstruidos en secuencia lineal. D5 ya pasa Migration Replay; D6–D8 deben revalidar tras el arreglo de D5 antes de integrarse en orden.
- #939 SEO AR/BR: ajuste editorial/regulatorio en curso; no demuestra integración de receta ni firma en producción.
- #940 Investor Workspace: reconstruido sin migraciones duplicadas; independiente del plan Jordan y pendiente de CI completo.
- Los PR originales duplicados o incompatibles (#926, #927, #928, #929 y #931) fueron cerrados al reemplazarlos por ramas limpias. #930 y #808 quedaron cerrados con bloqueos técnicos documentados. #810 fue reconstruido como #940 sin arrastrar su PR padre #809 ni migraciones duplicadas.

### Decisión vigente

**Lanzamiento comercial = NO-GO.** No se deben cambiar switches para simular una habilitación. No aplicar migraciones remotas, emitir cobros/refunds ni crear liquidaciones hasta tener autorización y evidencia E2E/financiera por país. No modificar Farmalink/CUIR, Memed/ICP-Brasil, firmas ni Android/versionCode durante esta absorción.

---

## Actualización de estado — 2026-12-02

- **Migraciones D2–D8 + PR #946 aplicadas selectivamente en Supabase Producción:** `20261119170000` (`46799152391`), `20261128170000` (`46799157779`), `20261128180000` (`46799162364`), `20261128210000` (`46799260450`), `20261129090000` (ya presente en prod), `20261129090500` (`46799417845`), `20261129100000` (`46799522682`), `20261129120000` (`46799618994`), `20261129130000` (`46799167590`) y `20261201090000` (`46799423120`). Edge Functions desplegadas desde `main`: `send-push-notification` (`46799528455`) y `create-call` (`46799623529`).
- **JR-003 (presencia/heartbeat):** Cerrado en código y en DB producción (`#922`, `#944`, `20261119170000`, `20261128170000`).
- **JR-004 / JR-019 (QR por acrílico y preflight):** Cerrado en código y en DB producción (`#934`, `#944`, `20261128180000`).
- **JR-007 (rate limit recuperación anónima):** Cerrado en código y en DB producción (`#937`, `20261129130000`). Pendiente validar IP en borde Cloudflare.
- **JR-008 / JR-009 (reembolsos AR y BR):** Se corrige el registro histórico (PR #936 fue cerrado y #942 solo implementó BR). Esta actualización extiende soporte idempotente a **AR/MLA** mediante `argentina-broker.ts` (`refund_payment`) y la migración `20261202031500`. Siguen pendientes las pruebas reales en cuentas TEST MLA y MLB.
- **JR-020 (FCM real + secreto runtime):** PR #945 y #946 integrados y Edge Function desplegada; **permanece abierto el bloqueo operativo** de alinear `PUSH_DISPATCH_SECRET` con `autamedica_push_dispatch_secret` en Vault y verificar recepción real en Android QA.
- **JR-022 (destino de pago Jordan):** Cerrado a nivel de esquema/RPC/API mediante `commercial_referral_partner_payout_destinations` (`20261202031500`); falta alta verificada de datos reales del socio y extractos reales AR/BR.
- **JR-001, JR-002, JR-012, JR-023:** Permanecen **ABIERTOS** (`NO-GO` comercial vigente). Runbook de contingencias y cierre formal publicado en `docs/jordan/JORDAN_DAY12_CONTINGENCY_AND_CLOSURE.md`.
