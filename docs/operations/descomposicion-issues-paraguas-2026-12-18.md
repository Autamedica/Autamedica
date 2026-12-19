# Auditoría y descomposición de issues paraguas — 2026-12-18

- **Fecha de corte:** 2026-12-18 (ejecución documentada el 2026-12-19 UTC-3)
- **Repositorio / base verificada:** `Autamedica/Autamedica`, rama `main` limpia (`9dc51e07` reportado por el operador; `git_status` verificado como `## main...origin/main` antes de crear rama)
- **Rama de este PR:** `docs/descomposicion-paraguas-2026-12-18` _(nota operativa: `git_create_branch("docs/descomposicion-paraguas")` devolvió `fatal: a branch named 'docs/descomposicion-paraguas' already exists` por una rama local previa sin upstream ni archivo; como la allowlist MCP no incluye `git checkout`/`git branch -D`, se creó esta rama limpia desde `main`)_
- **Issues paraguas auditadas (8):** `#548`, `#558`, `#600`, `#608`, `#697`, `#1053`, `#1060`, `#1109`
- **Antecedentes cerrados (no duplicar ni reabrir):** `#714`, `#717`
- **Regla de seguridad operativa:** Este documento propone criterios y acciones de descomposición/cierre. **No se cerró ninguna issue (0/8)**; todo cierre requiere aprobación explícita de Eduardo tras validar el cuerpo real en GitHub.

---

## 1. Cobertura, denominadores y límite de allowlist MCP

| Dimensión verificada | Resultado | Denominador / Base |
| --- | --- | --- |
| Estado limpio de `main` antes de escribir | **PASS** | **1/1** (`git_status` → `## main...origin/main`, `git_diff` vacío) |
| Lectura de documentos canónicos/operativos en `main` | **VERIFICADO** | **29/29** archivos leídos en `docs/` y raíz (`CHANGELOG.md`) |
| Menciones textuales directas a las 8 paraguas en esos 29 archivos | **0 halladas** | **0/8** issues encontradas literalmente en los 29 docs leídos (`git grep` no está en allowlist) |
| Lectura en vivo de GitHub Issues (`gh issue view/list`) | **BLOQUEADO POR ALLOWLIST** | **0/8** leídas desde GitHub (allowlist MCP sin `gh issue view/list` ni `gh pr list`) |
| Hallazgos concretos no cubiertos/abiertos rescatados desde `main` | **RESCATADOS** | **12** hallazgos verificables (`H-01` a `H-12`) con archivo fuente exacto |
| Antecedentes cerrados respetados sin duplicación | **RESPETADO** | **2/2** (`#714`, `#717` tratados exclusivamente como antecedente cerrado) |
| Issues cerradas durante esta auditoría | **NINGUNA** | **0/8** (pendiente verificación GitHub + aprobación explícita de Eduardo) |

### Límite explícito de la allowlist vigente

El conector Termux MCP expone exclusivamente 10 herramientas (`list_files`, `read_file`, `git_status`, `git_diff`, `write_file`, `replace_text`, `git_create_branch`, `git_commit_paths`, `git_push_current_branch`, `create_pull_request`). **No permite** ejecutar `gh issue view`, `gh issue list`, `gh pr list`, `git grep` ni `git log`.

Por esta restricción:
- **Falta verificar en GitHub (para las 8 issues):** título exacto, estado actual (`OPEN`/`CLOSED`), checklist/cuerpo completo, comentarios recientes, sub-issues y PRs enlazados de `#548`, `#558`, `#600`, `#608`, `#697`, `#1053`, `#1060` y `#1109`.
- **Falta verificar con `git grep` local:** si alguno de esos 8 IDs aparece en comentarios de código (`apps/`, `packages/`, `supabase/`, `.github/`) o en docs históricos fuera de los 29 archivos canónicos auditados.
- **No se infiere ni inventa** el título o contenido de ninguna de las 8 issues.

---

## 2. Tabla de auditoría y propuesta exacta por issue paraguas

> **Estado actual de recomendación para las 8 issues:** **MANTENER ABIERTA (BLOQUEADA EN VERIFICACIÓN GITHUB)** hasta correr el comando de la Sección 6. Ninguna debe cerrarse a ciegas sin contrastar su cuerpo en GitHub contra los hallazgos `H-01`–`H-12` y contra `#714`/`#717` (cerradas).

| Issue | Rango temporal estimado (por numeración) | Evidencia directa en 29 docs de `main` | Qué falta verificar en GitHub | Propuesta exacta (pendiente verificación y aprobación de Eduardo) | Destino de hallazgos rescatados si corresponde descomponer |
| --- | --- | --- | --- | --- | --- |
| `#548` | Bloque temprano (previo a PR `#559` FirmAR del 2026-10-26) | `0/29` menciones directas | Título, estado, ítems del checklist, comentarios y PRs enlazados | **Mantener abierta hasta `gh issue view 548`.** Si su alcance corresponde a hardening temprano/auth/refactor ya absorbido en `main`, cerrar como **completada** o **duplicada** solo tras confirmar que ningún ítem abierto cae en `H-01`–`H-12`; si mantiene pendientes de seguridad DB/auth/Android, descomponer en issues atómicas y cerrar el paraguas como **descompuesta**. | `H-06`, `H-10`, `H-12` |
| `#558` | Bloque oct 2026 (inmediatamente previo a PR `#559` FirmAR) | `0/29` menciones directas (`#559` sí figura en `docs/integrations/firmar-pfdr.md`) | Título, estado, relación con `#559` (FirmAR/certificados) o seguridad de oct 2026 | **Mantener abierta hasta `gh issue view 558`.** Si cubre certificados/FirmAR o remediación de seguridad oct 2026, rescatar explícitamente `H-09` (FirmAR `POST 503`, 3 certificados históricos AR `signed` sin `signature_method`, staging sin RPC) antes de cerrar como **completada/descompuesta**. | `H-09`, `H-10` |
| `#600` | Bloque oct–nov 2026 (entre PR `#584` y `#646`) | `0/29` menciones directas | Título, estado, relación con aislamiento AR/BR (`#646`), certificados (`#584`) o backup Nivel 4 | **Mantener abierta hasta `gh issue view 600`.** Si es paraguas de aislamiento/farmacias/compliance previo a `#646`–`#672`, no cerrar sin verificar si `H-05` (`GUEST_TOKEN_SECRET` faltante en 3 portales), `H-06` (Nivel 4) y `H-10` (72 recetas históricas AR/BR) ya tienen issue atómica propia; luego cerrar como **descompuesta** o **duplicada**. | `H-05`, `H-06`, `H-10` |
| `#608` | Bloque oct–nov 2026 (cercano a `#600` y `#646`) | `0/29` menciones directas | Título, estado, ítems pendientes y PRs vinculados | **Mantener abierta hasta `gh issue view 608`.** Si sus ítems fueron absorbidos por PRs `#646`–`#759` o por `#714`/`#717` (antecedentes cerrados, no duplicar), proponer cierre como **completada/duplicada** únicamente tras verificar que los bloques sin cierre productivo (`H-06`, `H-07`, `H-08`, `H-10`) tengan tracking atómico. | `H-07`, `H-08`, `H-10` |
| `#697` | Bloque nov 2026 (entre `#672` y `#700`/`#707`; cercano a `#714`/`#717`) | `0/29` menciones directas (`#700` Farmalink y `#707` Jordan QR sí figuran en docs) | Título, estado, solapamiento con `#714`/`#717` (cerradas), Farmalink (`#700`) o Jordan (`#707`–`#759`) | **Mantener abierta hasta `gh issue view 697`.** Contrastar contra `#714`/`#717` sin duplicarlas. Si es paraguas Jordan/Farmacia Express o Farmalink/Memed, rescatar los bloqueos externos aún abiertos (`H-02`, `H-03`, `H-04`, `H-07`, `H-08`) en issues atómicas y cerrar `#697` como **descompuesta** o **duplicada**. | `H-02`, `H-03`, `H-04`, `H-07`, `H-08` |
| `#1053` | Bloque dic 2026 (posterior a `#950` y `#1038`) | `0/29` menciones directas (`#1038` figura en `docs/qa/matriz-cobertura.md`) | Título, estado, relación con `#1038`, Matriz QA (`matriz-cobertura.json`), Guardia `42501` o Vademécum | **Mantener abierta hasta `gh issue view 1053`.** Si agrupa calidad/E2E/operaciones de diciembre 2026, verificar cobertura frente a `H-01` (Guardia `care_country` + `42501`), `H-07` (`#1038`), `H-11` (Vademécum Goodman 14e) y `H-12` (Matriz QA `NO APTO` / 0/19 E2E). Mantener abierta solo si tiene dueño y criterio binario único, o descomponer y cerrar. | `H-01`, `H-07`, `H-11`, `H-12` |
| `#1060` | Bloque dic 2026 (inmediatamente posterior a `#1053`) | `0/29` menciones directas | Título, estado, solapamiento con `#1053`, `#1109` y PRs recientes de dic 2026 (hasta `#1136`) | **Mantener abierta hasta `gh issue view 1060`.** Si duplica parcial o totalmente `#1053` o agrupa tareas ya entregadas antes del PR `#1136`, proponer cierre como **duplicada** o **completada** tras rescatar cualquier ítem vivo en `H-01`–`H-12`. | `H-01`, `H-04`, `H-11`, `H-12` |
| `#1109` | Bloque dic 2026 (reciente, previo a PR `#1136` de home) | `0/29` menciones directas | Título, estado, checklist actual y qué parte quedó cubierta por commits hasta `9dc51e07` / PR `#1136` | **Mantener abierta hasta `gh issue view 1109`.** Por ser la más reciente, verificar primero qué sub-ítems ya aterrizaron en `main` (`9dc51e07`) y mantener abierta únicamente con el remanente verificable (o descomponer en 1–3 issues atómicas ejecutables y cerrar el paraguas). | Según contraste directo con `main` (`9dc51e07`) |

### Antecedentes cerrados (solo referencia, prohibido duplicar)

- **`#714`** — Antecedente cerrado. No reabrir ni generar issues duplicadas para su alcance ya resuelto.
- **`#717`** — Antecedente cerrado. No reabrir ni generar issues duplicadas para su alcance ya resuelto.

---

## 3. Hallazgos no cubiertos / abiertos rescatados desde `main` (`docs/`)

Los siguientes **12 hallazgos** están documentados como pendientes, bloqueados o `NO-GO` en los archivos vigentes de `main`. Al descomponer o cerrar cualquiera de las 8 issues paraguas, **ninguno de estos puntos debe quedar huérfano**:

| ID | Dominio | Hallazgo verificable en `main` | Evidencia exacta en el repo | Destino propuesto si no tiene issue atómica activa |
| --- | --- | --- | --- | --- |
| `H-01` | Guardia / DB P0 | 7 criterios de cierre de remediación `patients.care_country` (`~1.689` pacientes históricos en `NULL`, 95,5%) y `SQLSTATE 42501` en `set_jordan_br_dispatch_quote()` siguen sin marcar como verificados en producción. | `docs/operations/GUARDIA_CARE_COUNTRY_AND_42501_REMEDIATION.md` (secciones 3 y 4) | Issue atómica P0 de ejecución en producción (`preview` → `apply(false)` + verificación `0` errores `42501` AR/BR). |
| `H-02` | Jordan / FCM (`JR-020`) | Bloqueo operativo abierto: desalineación entre `PUSH_DISPATCH_SECRET` (Edge) y `autamedica_push_dispatch_secret` (Vault) produce `HTTP 401` en `pg_net`; falta probe `HTTP 400` y recepción real de oferta 30s en Android QA en background. | `docs/jordan/JORDAN_DAY12_CONTINGENCY_AND_CLOSURE.md` (C-02, Sec. 3 #1); `docs/jordan/JORDAN_RISK_REGISTER.md` (`JR-020`) | Issue atómica P0 de alineación Vault/Edge + prueba física FCM en Android QA. |
| `H-03` | Jordan / Finanzas (`JR-008`, `JR-009`, `JR-017`, `JR-022`) | Código de reembolsos AR/MLA y BR/MLB y tabla `commercial_referral_partner_payout_destinations` implementados, pero faltan pruebas reales en sandbox MLA y MLB, alta verificada del destino de pago de Jordan y conciliación con 1 extracto real AR + 1 BR. | `docs/jordan/JORDAN_DAY12_CONTINGENCY_AND_CLOSURE.md` (Sec. 1 Días 5–7, Sec. 3 #2); `docs/jordan/JORDAN_RISK_REGISTER.md` | Issue atómica P1 de validación PSP TEST (MLA/MLB) + alta destino Jordan + conciliación real. |
| `H-04` | Staging / Go-Live (`JR-001`, `JR-002`, `JR-012`, `JR-023`) | Staging `qqevyncgnanpmvauehys` tiene divergencia severa vs producción (227 vs 387 migraciones; faltan `dispatch_offers`, `pharmacy_guest_dispatch_sessions`, `pharmacy_dispatch_pricing_configs`, objetos de certificados AR y Memed). Switches productivos de Jordan están en `true` desde 2026-11-14 sin E2E integral (`NO-GO`). | `docs/jordan/JORDAN_RISK_REGISTER.md`; `docs/operations/staging-environment.md`; `docs/releases/JORDAN_RELEASE_EVIDENCE.md` | Issue atómica P1 de reconstrucción/paridad de staging + acta formal de GO/NO-GO. |
| `H-05` | Seguridad / Guest Video HMAC | Auditoría de runtime reportó binding encriptado `GUEST_TOKEN_SECRET` ausente (`HTTP 500` al probe de bearer inválido) en `autamedica-patients`, `autamedica-companies` y `autamedica-admin` (solo `web` y `doctors` devolvían `401`). Requiere rotación coordinada con cero llamadas activas y re-probe 5/5 en `HTTP 401`. | `docs/security/PHARMACY_GUEST_TOKEN_CUTOVER_20261104.md` | Issue atómica P0 de cutover `GUEST_TOKEN_SECRET` en los 5 proyectos Pages + Edge y verificación 5/5 `HTTP 401`. |
| `H-06` | Disaster Recovery / Nivel 4 | `NIVEL 4 NO ACREDITADO`: falta escrow independiente y prueba de descifrado de clave GPG privada fuera de R2/GitHub (Puerta A), `storage_service_restore_verified=false` con metadatos/versiones/RLS clínicos originales y revisión de 2 buckets `public=true` (Puertas A/B), simulacro de alertas (Puerta D) y ventana de 72 h (Puerta E). | `docs/database/NIVEL4_ESTADO_VERIFICADO_2026-11-04.md` | Issue atómica de continuidad/DR separada por puertas A–E (no mezclar con features de producto). |
| `H-07` | Recetas AR / Farmalink + Firma + `#1038` | Homologación productiva Farmalink no acreditada (`FARMALINK_ENABLED=false`); 2 intentos DEMO previos (`idOrganizacion=100`) sin conciliación formal; gate técnico PAdES acoplado en `issue-prescription.service.ts` vs normativa de receta electrónica (firma electrónica); caso permanente `CASE-FARMALINK-AR-1038-2026-12-10` (issue `#1038`) aún en `brecha`. | `docs/integrations/farmalink-homologacion.md`; `docs/integrations/farmalink-reconciled-20261105.md`; `docs/legal/firma-medica-argentina.md`; `docs/qa/matriz-cobertura.md` | Mantener tracking en `#1038` (contingencia Farmalink) + issue atómica de decisión técnica sobre gate PAdES y go-live Farmalink AR. |
| `H-08` | Recetas y Atestados BR / Memed | `memed_prescriptions` en `0` filas productivas; paciente BR consentido carece de `patients.cpf` válido; `MEMED_MOBILE_ENABLED` sin preflight runtime acreditado; atestados BR quedan en `draft` sin ruta Memed/ICP-Brasil; en `JORDAN_RELEASE_EVIDENCE.md` se registró bloqueo `farmalink_registration_required` en `issuePrescription()` para BR. | `docs/qa/prescription-provider-e2e-runbook.md`; `docs/integrations/memed-pilot-go-live-20261103.md`; `docs/compliance/brasil/atestados-memed-gap.md`; `docs/releases/JORDAN_RELEASE_EVIDENCE.md` | Issue atómica BR dividida en: (a) piloto E2E Memed recetas (`ar/br` runbook) y (b) contrato de atestados BR vía Memed/ICP-Brasil. |
| `H-09` | Certificados AR / FirmAR PFDR | 3 certificados históricos AR `signed` con `signature_method IS NULL` sin validar; falta E2E con médico/paciente DEMO para `electronic_verified`; canal FirmAR/PFDR (`EX-2026-104186995-APN-DNFDEIT#JGM`) sigue en `POST 503` fail-closed, sin tabla `medical_certificate_signing_sessions` aplicada ni verificador criptográfico PAdES independiente. | `docs/clinical/ar-certificate-electronic-readiness-20261103.md`; `docs/integrations/firmar-pfdr.md` | Issue atómica P1 (E2E certificado electrónico AR) + issue bloqueada-externa para canal FirmAR/PFDR post-autorización institucional. |
| `H-10` | Datos históricos Farmacias & Hardening DB (`JR-014`–`JR-016`) | 72 recetas históricas AR con prescriptor BR (23 PDFs sin campo `/FT /Sig`) + 26 fichas médicas activas sin país pendientes de revisión individual; inventario de 67 funciones `SECURITY DEFINER` ejecutables por `authenticated`, tablas con RLS sin policy y protección de contraseñas filtradas deshabilitada en Supabase. | `docs/security/pharmacy-country-isolation-20261102.md` (Sec. 6 y 8); `docs/jordan/JORDAN_RISK_REGISTER.md` (`JR-014`, `JR-015`, `JR-016`) | Issue atómica de auditoría de datos históricos AR/BR + issue atómica de hardening Supabase Advisor. |
| `H-11` | Vademécum AR Goodman 14e / CDS | 0/22 perfiles aprobados clínicamente (`EXTRACTED_REVIEW_REQUIRED`); Edge Function `ar-vademecum-clinical` y tablas sin desplegar; `PatientClinicalContext.medications` es texto libre sin normalización ni datos estructurados de función renal/hepática/embarazo; parche de gate fail-closed en Android sin compilación/tests Gradle ejecutados. | `docs/clinical/vademecum-ar-goodman14/SESSION_CHECKPOINT.md`; `docs/clinical/vademecum-ar-goodman14/implementation-gaps.md` | Issue atómica de contrato clínico tipado + revisión farmacológica + despliegue backend/Gradle CI del Vademécum CDS. |
| `H-12` | Matriz QA, E2E 19 flujos, Android SFU/Backlog y B2C WhatsApp | Matriz QA en `NO APTO` (11.520 celdas con brechas, incluye regresión `CASE-ONBOARDING-BLANK-SCREEN-2026-12-11`); 0/19 flujos E2E en PASS (`docs/e2e/AUDITORIA_E2E_MATRIZ_19_FLUJOS.md`); Android SFU Gates 2–6 y purga legacy `WebRTCEngine.kt` pendientes; Android backlog Waves 0–3 (validación/locking anamnesis, cleanup realtime, instrumentation tests); B2C WhatsApp AR pendiente de Embedded Signup Meta y secretos webhook. | `docs/qa/matriz-cobertura.md`; `docs/e2e/AUDITORIA_E2E_MATRIZ_19_FLUJOS.md`; `docs/integrations/android-sfu-verification-plan.md`; `docs/ANDROID_SENIOR_BACKLOG_2026-03-06.md`; `docs/B2C_WHATSAPP_ADMIN_AR_20261106.md` | Mantener descompuesto por superficie (QA Matrix / Android SFU + Waves / B2C WhatsApp Meta), nunca re-agrupado en un paraguas único. |

---

## 4. Issues/PRs viejos o dudosos relacionados detectados en `docs/`

Al revisar los 29 documentos de `main` aparecieron referencias viejas o potencialmente obsoletas que suelen causar ruido o falsos bloqueos al auditar issues paraguas:

1. **PRs Draft/abiertos citados en snapshots de noviembre 2026 que deben cruzarse en GitHub:**
   - `docs/database/NIVEL4_ESTADO_VERIFICADO_2026-11-04.md` cita como abiertos/Draft: `#650`, `#653`, `#655`, `#667`, `#668`, `#670`, `#672`. (Nótese que `docs/integrations/farmalink-reconciled-20261105.md` ya confirma `#655` fusionado).
   - `docs/security/pharmacy-country-isolation-20261102.md` cita `#646` como no fusionado.
   - `docs/releases/JORDAN_RELEASE_EVIDENCE.md` cita `#728`, `#744`, `#757` como abiertos / audit red.
   - `docs/jordan/JORDAN_RISK_REGISTER.md` (corte 2026-11-29 / 2026-12-02) documenta como ya cerrados/reemplazados `#808`, `#809`, `#810`, `#926`–`#931`, `#936` y como absorbidos `#918`, `#921`, `#922`, `#924`, `#934`, `#935`, `#937`, `#938`, `#942`, `#944`–`#946`, `#950`.
   - **Acción recomendada:** verificar estado real en GitHub de `#646`, `#650`, `#653`, `#667`, `#668`, `#670`, `#672`, `#728`, `#744`, `#757` y cerrar los obsoletos o actualizar los enlaces de las issues paraguas antes de cerrarlas.
2. **Issue activa relacionada ya identificada en `main`:**
   - `#1038` (fallo/contingencia Farmalink AR, citada en `docs/qa/matriz-cobertura.md`). Verificar que no se duplique al descomponer `#1053` / `#1060` / `#1109`.
3. **Documentos históricos de seguimiento de feb–abr 2026 (no son fuente de verdad vigente según `docs/INDEX.md`):**
   - `docs/PROJECT_TRACKING_MAP.md` (2026-03-01), `docs/ANDROID_SENIOR_BACKLOG_2026-03-06.md` (TTL expirado 2026-04-06), `docs/REFACTOR_WORKSTREAM_BACKLOG.md` (2026-04-02), `docs/PRODUCTION_READINESS_2026-02-19.md`, `docs/DB_FRONTEND_CONFRONTATION_AUDIT_2026-03-19.md`, `docs/CHECKLIST_AUDITORIA_2026-04-17.md`, `CHANGELOG.md` (última generación automática 2026-02-22).
   - **Acción recomendada:** cualquier issue paraguas vieja (`#548`, `#558`, `#600`, `#608`) que cite métricas o TODOs de estos snapshots debe revalidarse contra el código actual de `main` antes de rescatar sus ítems.

---

## 5. Criterio de decisión para aprobación de cierres por Eduardo

Al completar la lectura de GitHub (Sección 6), clasificar cada una de las 8 issues en exactamente uno de estos cuatro destinos:

1. **Cerrar como `completada`:** 100% de los criterios del cuerpo están verificados en `main` (`9dc51e07` o posterior) y en producción cuando aplique, con evidencia trazable.
2. **Cerrar como `duplicada`:** Todo su alcance está cubierto por una issue activa más específica o por antecedentes ya cerrados (`#714`, `#717` u otro PR/issue verificado), citando el número exacto.
3. **Cerrar como `no aplica`:** El supuesto técnico/arquitectónico quedó obsoleto (p. ej. portal o arquitectura retirada en `main`), documentando el motivo exacto.
4. **Descomponer y cerrar (o mantener abierta acotada):** Si contiene hallazgos reales aún vivos (`H-01`–`H-12`), abrir/vincular primero las issues atómicas con criterio binario de cierre y solo entonces cerrar la paraguas con enlace explícito a cada hija.

**Recordatorio obligatorio:** Ninguna issue se cierra sin aprobación explícita de Eduardo por número de issue.

---

## 6. Comando exacto de verificación pendiente en Termux (fuera de allowlist MCP)

Ejecutar en Termux (con `gh auth status` válido) para completar los campos pendientes de la Sección 2 sin inventar datos:

```bash
# 1. Leer estado, título, labels, cuerpo y comentarios de las 8 issues paraguas
for n in 548 558 600 608 697 1053 1060 1109; do
  echo "==================== ISSUE #$n ===================="
  gh issue view "$n" --json number,state,title,labels,url,updatedAt,body --jq '
    "#\(.number) [\(.state)] \(.title)\nURL: \(.url)\nUpdated: \(.updatedAt)\nLabels: \([.labels[].name] | join(", "))\n---\n\(.body)"
  '
done

# 2. Confirmar estado cerrado de los antecedentes #714 y #717 (solo lectura)
for n in 714 717; do
  gh issue view "$n" --json number,state,title,url --jq '"Antecedente #\(.number) [\(.state)] \(.title) (\(.url))"'
done

# 3. Buscar referencias literales en todo el repositorio
git grep -nE '#(548|558|600|608|697|714|717|1053|1060|1109)\b' -- docs/ apps/ packages/ supabase/ .github/ || true

# 4. Verificar si quedan issues viejas/dudosas abiertas y PRs históricos aún abiertos
gh issue list --state open --limit 100 --json number,title,updatedAt,labels
```
