# Farmalink punta a punta 6/6 — matriz E2E de dispensa y gates supervisados

- **Fecha:** 2026-12-29
- **Owner:** QA / Clinical Core (issue #1399)
- **Estado:** Matriz offline en mocks/fixtures. **Producción NO ejecutada y NO habilitada.**
- **Suite de referencia:** [`apps/web/src/lib/prescriptions/farmalink.dispensa-e2e.test.ts`](../../apps/web/src/lib/prescriptions/farmalink.dispensa-e2e.test.ts)

## 1. Alcance y límites

Esta documentación y su suite automatizada verifican los contratos internos de AutaMedica sin realizar llamadas de red a Farmalink, farmacias adheridas ni terceros. Durante la ejecución de los tests `globalThis.fetch` queda bloqueado de manera explícita (`network_forbidden_in_offline_e2e`).

- Todos los identificadores de paciente, médico, farmacéutico, farmacia, credenciales OAuth/OID, PDF y números de receta usados en la suite son **sintéticos**.
- **No acredita** que una receta real haya sido emitida, firmada, consultada, cancelada ni dispensada en producción o en una farmacia adherida.
- **No incluye** valores de secretos, tokens, correos, pagos ni migraciones aplicadas.
- El `FarmalinkClient` actual expone `generateAccessToken`, `altaReceta`, `consultaReceta`, `consultaRecetaResult` y `bajaReceta`; **no implementa dispensa remota** en el switch de Farmalink.

## 2. Matriz E2E emisión → consulta → verificador → dispatch → dispensa

| ID | Etapa | Módulos reales ejercitados | Estado offline | Evidencia esperada (sin PII ni secretos) | Gate supervisado para producción |
| --- | --- | --- | --- | --- | --- |
| `E2E-01` | Emisión Farmalink (reserva once-only + `altaReceta`) | `buildFarmalinkAltaRecetaRequest`, `claimFarmalinkIssue`, `FarmalinkClient.altaReceta`, `recordFarmalinkIssue` | `MOCK_VERIFICADO` | Reserva atómica previa a HTTP con hash SHA-256 del payload, `idOrganizacion=182` sin `puntoEmisor`, `redirect: 'manual'`, `vendor_id` numérico persistido y bloqueo ante timeout/504 o doble intento sin retry automático. | `gate:alta_produccion_real`: `FARMALINK_ENABLED=true`, `FARMALINK_BASE_URL=https://servicios.farmalink.com.ar`, secretos en runtime, conciliación previa y aprobación explícita de Eduardo. |
| `E2E-02` | Consulta Farmalink y conciliación conservadora | `buildFarmalinkConsultaRecetaRequest`, `FarmalinkClient.consultaRecetaResult`, `matchesFarmalinkConsulta`, `reconcileFarmalinkPrescription` | `MOCK_VERIFICADO` | Normalización de estado (`vigente`, `dispensada_parcial`, `dispensada`, `anulada`, `vencida`, `no_encontrada`), rechazo fail-closed ante campos adicionales o flags conflictivos, y bloqueo `farmalink_consulta_contract_unverified` mientras no esté validada la revisión real. | `gate:consulta_produccion_real`: respuesta real de `consultaReceta` sobre receta autorizada para confirmar esquema sin mutación ni baja. |
| `E2E-03` | Verificador público QR / CUIR | `GET /api/verify/[cuir]`, `verifyPublicPrescription`, `verifyPrescriptionPdf` | `MOCK_VERIFICADO` | Solo valida recetas AR Farmalink confirmadas en producción con CUIR canónico `0268` (41 dígitos), integridad SHA-256 del PDF almacenado y cero PII; falla cerrado ante intentos TEST, estado `unknown`/`reserved`/`rejected`, bytes alterados o estados post-dispensa (`dispensed_partial`, `dispensed_total`). | Evidencia real sobre receta productiva autorizada confirmando coincidencia de PDF/CUIR y respuesta negativa tras dispensa. |
| `E2E-04` | Dispatch en farmacia adherida (entrega de documento) | `GET /api/pharmacy/dispatch/[id]`, `signGuestToken`, `verifyGuestToken` | `MOCK_VERIFICADO` | Acceso invitado sin login mediante token firmado acotado al request (`callId` + `roomId`), devolviendo `verificationCode` = CUIR; rechazo `401` ante token ausente, token de otra sala o médico de país extranjero (`BR` sobre dispatch `AR`). | Verificación supervisada con QR/token real en circuito controlado. |
| `E2E-05` | Validación farmacéutica y dispensa local fail-closed | `dispensationService.claimOrder`, `validate`, `dispense`, `dispensationRepo` | `MOCK_VERIFICADO` | Checklist completo de 6 validaciones (más `controlled_substance` cuando aplica), bloqueo (`blocked`) ante validación fallida, rechazo de farmacéutico extranjero, idempotencia UUID v4 sin duplicar evento físico (`idempotency_conflict` si cambia el payload), verificación del commit en DB (`dispensation_commit_not_verified`) y cierre inmediato del verificador público tras dispensa parcial y total. | Validación sobre farmacia adherida real con matrícula verificada y PostgreSQL productivo/staging autorizado (fuera de esta PR). |
| `E2E-06` | Dispensa real en red Farmalink adherida | `FarmalinkClient` (sin método `dispensarReceta`) | **`NO_DEMOSTRADO / GATE_SUPERVISADO`** | Acuse real de dispensa emitido por la farmacia adherida/switch con número de receta, fecha, matrícula farmacéutica y verificación posterior mediante `consultaReceta` en estado `dispensada_parcial` o `dispensada`. | `gate:dispensa_farmacia_adherida_real`: no simulable como éxito en tests offline. Requiere farmacia adherida real, receta productiva autorizada y aprobación explícita de Eduardo. |
| `E2E-07` | Baja controlada (`bajaReceta`) | `buildFarmalinkBajaRecetaRequest`, `FarmalinkClient.bajaReceta` | `MOCK_VERIFICADO` (solo payload/mock) | Armado y contrato HTTP verificados sin red. No se canceló ninguna receta real. | `gate:baja_supervisada_real`: prohibida sin `nroRecElectronica` real confirmado y autorización expresa. |

## 3. Separación explícita de aprobaciones (APTO)

Las tres decisiones son independientes y **no se infieren unas de otras**:

1. **APTO técnico offline (mocks y contratos)**
   - Solo refleja que la suite automatizada en **GitHub Actions** ejecutó correctamente `farmalink.dispensa-e2e.test.ts` y las regresiones relacionadas sin red.
   - No habilita merge automático ni operación clínica real.
2. **Merge a `main`**
   - Requiere revisión técnica, CI verde sobre el SHA exacto del PR y aprobación explícita de Eduardo.
3. **APTO producción / emisión / dispensa real en farmacia adherida**
   - Permanece **BLOQUEADO (`aptoProduccion = false`)** mientras falte cualquiera de los siguientes gates supervisados:
     - `eduardo_approval`: autorización explícita de Eduardo para ejecutar en producción.
     - `previous_attempts_reconciled`: conciliación documentada de intentos previos ambiguos.
     - `prod_alta_evidence`: evidencia real de `altaReceta` productiva con `nroRecElectronica` y `codigo` `00`/`0`.
     - `prod_consulta_schema_verified`: validación del esquema real devuelto por `consultaReceta` (revisión del contrato de conciliación).
     - `prod_pharmacy_dispense_evidence`: evidencia real de dispensa en farmacia adherida contrastada con `consultaReceta` y con cierre del verificador público.

## 4. Evidencia faltante al cierre de esta PR

- Ejecución de CI en GitHub Actions sobre el head SHA de esta rama (no se ejecutaron installs, lint, typecheck, builds ni tests locales).
- Evidencia de red productiva de `altaReceta`, `consultaReceta` y `bajaReceta` autorizada.
- Evidencia de dispensa física/remota en una farmacia adherida real de Argentina.
- Conciliación formal pendiente con el proveedor documentada en [`farmalink-reconciliation-runbook.md`](./farmalink-reconciliation-runbook.md).
