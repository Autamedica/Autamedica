# AUDITORÍA DE REGRESIONES — AUTAMEDICA

- **Repositorio**: `Autamedica/Autamedica`
- **Base auditada**: `origin/main` @ `44aebdb18ccf5e22bdd5a906e61a01a0331fdcf0` (PR #916, 2026-11-28)
- **Rama de trabajo**: `audit/clinical-rx-regressions` (worktree aislado en `/root/Autamedica-src/.audit-worktree`; los cambios preexistentes de `/root/Autamedica-src` en `main` @ `7e31f9b` se conservaron intactos)
- **Commits de correcciones y pruebas de regresión**: `3af767722bc7e260e21609cf6402c82432249ee0` (`3af7677`), `75fe34b837ef862bce27141a3dd79cd9482cda28` (`75fe34b`)
- **Fecha**: 2026-11-28

---

## 1. Estado funcional por país y plataforma

| Jurisdicción / Plataforma | Recetas (creación → firma → entrega) | Certificados / Atestados | Órdenes médicas / Workspace | Estado tras correcciones |
| :--- | :--- | :--- | :--- | :--- |
| **Argentina — Web** | Creación de borrador, emisión vía Farmalink/RCTA (`issue-prescription.service.ts`), validación REFEPS/SSS, verificación pública `/verify/[cuir]`, descarga privada PDF con evidencia PAdES. Corregida resolución `snake_case` y fallback de strings vacíos (`""`) de medicamentos en `medical-history.service.ts`, `pharmacy/dispatch/[id].ts`, `patients/prescriptions/{index,[id]}.ts` y `patient-clinical-workspace.ts`, más acceso a workspace para pacientes de despacho. | **Corregido bloqueo crítico y race de re-render**: `DoctorsPrescriptionsPage.tsx` cerraba `CertificateCreateModal` al crear el borrador AR; además `CertificateCreateModal.tsx` re-ejecutaba `GET /issue` y destildaba confirmación cuando `onCreated` cambiaba de referencia al refrescar certificados. Ambos corregidos. **Pendiente acotado**: emisión de certificado electrónico AR para invitados de farmacia QR sin `user_id` ni `patient_private_identities` (requiere ajuste en RPC de firma AR, respetando restricción de no alterar reglas de firma argentina). | Acceso a signos vitales, seguimientos y prescripciones del workspace ahora reconoce `pharmacy_dispatch_requests`. Enriquecimiento de pacientes eventuales corregido y cubierto por tests en `GET /api/doctors/certificates`. | **Operativo con reservas acotadas** (pendiente invitado QR en firma electrónica AR y validación en vivo con Farmalink/RENAPER). |
| **Argentina — Android** | Creación/emisión vía Edge Function `issue-prescription`, manejo de errores Farmalink y descarga PDF privada vía `PrescriptionPdfDownloader`. | Emisión y revisión de certificados electrónicos AR vía `/api/doctors/certificates/[id]/issue` (Bearer auth) y descarga privada PDF. | Workspace clínico y órdenes médicas (`issue-medical-order`) alineados con contratos PostgREST (`check-boundary-contracts.mjs` PASS). | **Operativo en contratos/código** (tests unitarios Android/Gradle no ejecutados localmente por falta de Android SDK `platforms/` en el entorno; último `Android CI` en `main` #916 en verde). |
| **Brasil — Web** | Flujo oficial exclusivamente vía Memed (`MemedPrescriptionWidget` → `/api/doctors/prescriptions/memed-token` → `/api/doctors/prescriptions/memed-event`), respetando bloqueo PR #914 contra fallback PAdES interno. **Corregidos**: dead-ends de `onFallbackToNativePrescription`, quick-actions `new=1`/`renewFrom` en BR (incluyendo cuando Memed no está habilitado), `PostConsultationReport.tsx` (ahora abre `MemedPrescriptionWidget` en BR y nunca `<PrescriptionCreateModal>`), banner `memedDelivery` localizado a pt-BR, crash `redirect: 'error'` + resolución recursiva `digital_link_data.pdf.data.attributes.url` al proxear PDF de Memed para invitados, fuga de JWT Bearer en `downloadUrl`, crash 500 en `GET /api/patients/prescriptions/memed-<uuid>`, y fuga de atestados puros en feeds de recetas del paciente y workspace del médico. | Borrador con sigilo CID-10 (CFM) + handoff a Memed + historial unificado (PR #915). **Corregido**: refresco de certificados al emitir/borrar desde Memed en `DoctorsPrescriptionsPage` y enriquecimiento country-aware de CPF/nombre de pacientes eventuales/BR en `GET /api/doctors/certificates` con tests dedicados. | Habilitación profesional BR (`doctor_brazil_credentials`, CFM, ICP-Brasil, SNCR B1) intacta con trigger anti-escalamiento. `GET /api/doctors/patients/[patientId]/prescriptions` filtra atestados puros de Memed y resuelve `commercial_name` cuando `generic_name` es `""`. | **Operativo en contratos/unit tests** (pendiente smoke E2E con credenciales reales de Memed/CFM/VIDaaS y validación en workerd). |
| **Brasil — Android** | Flujo oficial Memed móvil vía `memed-mobile-preflight` → `session-exchange` → Custom Tabs (`MemedMobileRoute`). **Corregido**: filtro `isPureMemedAtestado` crash-safe (`as? JsonPrimitive`) en `PrescriptionRepositoryImpl.kt` para no mezclar atestados puros en "Minhas receitas", fallback `"Receita digital Memed"` en pt-BR y mapeo amigable pt-BR para `br_requires_memed_provider` (PR #914). | Creación de borrador BR con CID-10 y apertura de Memed móvil. **Pendiente de paridad**: `MedicalCertificateRepositoryImpl.getDoctorCertificates()` solo consulta `medical_certificates` por PostgREST y no incluye atestados emitidos en `memed_prescriptions` (tabla restringida a `service_role`, a diferencia de Web PR #915). | Contratos Kotlin/PostgREST/strings verificados por `check-boundary-contracts.mjs` PASS. | **Parcialmente operativo / pendiente de paridad y verificación Gradle** (falta historial de atestados Memed en médico Android y ejecución de `./gradlew testDebugUnitTest` en CI). |

---

## 2. Flujos que funcionan correctamente

Los siguientes flujos fueron inspeccionados de extremo a extremo y respaldados por pruebas automatizadas ejecutadas en esta auditoría:

1. **Aislamiento jurisdiccional AR vs BR y gobernanza de proveedores**:
   - `prescription-issuance-gate.ts` y `POST /api/doctors/prescriptions/[id]/issue` bloquean cualquier emisión PAdES interna en Brasil (`409 br_requires_memed_provider`, PR #914) y mantienen Farmalink + firma electrónica argentina intactas para AR.
   - `InCallDocumentPolicy.kt` (Android) y `resolveDoctorContext` en APIs Web verifican matrícula (`CRM + UF` → BR, `MN/MP` → AR) y coincidencia de `care_country` con el paciente.
   - `GET /api/doctors/certificates` nunca consulta `memed_prescriptions` para médicos AR (validado en `certificates/index.test.ts`).
2. **Gobernanza de firma y entrega de documentos**:
   - Ningún PDF firmado se expone de forma pública: `/api/doctors/prescriptions/[id]/pdf`, `/api/doctors/certificates/[id]/pdf`, `/api/patients/prescriptions/[id]/pdf` y `/api/pharmacy/dispatch/[id]/documents/[docId]` validan sesión/token, verificación de firma e integridad SHA-256 antes de servir bytes.
   - `/api/verify/[cuir]` expone únicamente metadatos públicos no sensibles y nunca enlaces de descarga privados.
   - En Brasil, los documentos Memed solo se habilitan para entrega al paciente cuando `pdf_signature_verified === true` o `(provider_reported_signed === true && patient_delivery_eligible === true)`.
   - El sigilo médico CID-10 en Brasil (`brazilian-certificate-cid.ts`, 12 tests) exige solicitud expresa del paciente y fuerza `hide_diagnosis: true`.
3. **Contrato Farmalink y reconciliación (mocks)**:
   - Suites `farmalink.issue-gate.test.ts`, `farmalink.pdf-credential.test.ts`, `farmalink.reconciliation.test.ts`, `prescription.backend.test.ts`, `prescription.backend.country.test.ts` pasan completamente.
4. **Handoff móvil de Memed (Android ↔ Web)**:
   - Flujo `memed-mobile-preflight` → token de intercambio de un solo uso (`memed_mobile_session_handoffs`) → `POST /api/doctors/memed-mobile/session-exchange` → `MemedMobileRoute.tsx` verificado por pruebas (`memed-mobile-handoff.test.ts`).
5. **Contratos de frontera (SQL / Edge Functions / PostgREST / Android)**:
   - `node scripts/ci/check-boundary-contracts.mjs` validó 27 Edge Functions, 322 funciones SQL activas, 807 consultas PostgREST `.select()` en 198 tablas, 1434 referencias de filtro/orden Web, 154 call sites formateados de Android, 125 `Columns.list()` y 297 archivos Kotlin sin discrepancias.

---

## 3. Regresiones confirmadas y su PR de origen

Todas las atribuciones se sustentan en evidencia directa de `git blame` y `git show`. Cuando un defecto proviene del commit base injertado anterior al ciclo de PRs recientes (`761ef6f`, PR #855, 2026-11-21) o fue expuesto/agravado por un PR reciente, se declara explícitamente sin falsas atribuciones.

| ID | Severidad | Defecto confirmado y evidencia | Archivo y línea (pre-fix) | Commit / PR de origen | Estado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **REG-01** | **Alta** | **Fuga de atestados puros de Memed BR al feed de recetas del paciente (Web y Android)**: `memed-event.ts:381-387` siempre persiste `medication_name: 'Atestado médico Memed'` junto a `medications: []`. El filtro agregado en PR #897 exigía `!asText(provider.medication_name)` / `== null`, por lo que `isPureAtestado` evaluaba siempre a `false` y los atestados puros aparecían como recetas. | `apps/web/src/pages/api/patients/prescriptions/index.ts:187-191`; `apps/android/.../PrescriptionRepositoryImpl.kt:108-113` | `58864ea` — **PR #897** (`fix(memed): close BR Memed, VIDaaS WebView, deletion sync, and guest delivery gaps`, 2026-11-26) | **Corregido** (`3af7677`) |
| **REG-02** | **Alta** | **Proxy de PDF Memed para invitados incompatible con Cloudflare Workers (`workerd`) y redirecciones S3/CloudFront**: `fetch(pdfUrl, { redirect: 'error' })` lanza excepción en `workerd` (que no soporta `redirect: 'error'`, documentado en `memed.service.ts:157`) y falla ante redirects legítimos de Memed hacia S3/CloudFront, degradando siempre a 302 externo. | `apps/web/src/pages/api/pharmacy/dispatch/[id]/documents/[docId].ts:126-131` | `58864ea` — **PR #897** (2026-11-26) | **Corregido** (`3af7677`) |
| **REG-03** | **Alta** | **Callejones sin salida en Web BR tras bloquear fallback PAdES interno**: PR #914 restringió `<PrescriptionCreateModal>` en BR únicamente a `createModalInitialMode === "external"`, pero dejó activos: (a) `onFallbackToNativePrescription` en `DoctorsPrescriptionsPage.tsx:1581-1585`, (b) `requestedQuickAction === "prescriptions"` y `renewFromId` (`DoctorsPrescriptionsPage.tsx:345-382`) abriendo modo `"registered"` invisible para BR (incluso cuando `externalProviderEnabled=false`), (c) `DoctorCallPage.tsx:833-874` y `PostConsultationReport.tsx:555-573` abriendo `<PrescriptionCreateModal>` en BR que terminaba en HTTP `409 br_requires_memed_provider` con borrador huérfano, y (d) copy en español en `MemedPrescriptionWidget.tsx` y el banner BR-only `memedDelivery`. | `DoctorsPrescriptionsPage.tsx:345-382, 1391-1395, 1512-1534, 1581-1585`; `DoctorCallPage.tsx:833-874`; `PostConsultationReport.tsx:519-573`; `MemedPrescriptionWidget.tsx:200-203, 286-299` | Regresión introducida al interactuar **PR #914** (`e78690e`, 2026-11-28) y **PR #901** (`5714aa3`, 2026-11-27) sobre callbacks legados de `761ef6f` (PR #855) | **Corregido** (`3af7677`, `75fe34b`) |
| **REG-04** | **Media** | **Falta de mapeo de error `br_requires_memed_provider` y copy español en Memed Android**: PR #914 incorporó el código `br_requires_memed_provider` en backend, pero `PrescriptionRepositoryImpl.kt` no lo traducía; además usaba `"Prescripción Memed"` en español para `countryCode = "BR"` y `.jsonPrimitive` sin cast seguro en `isPureMemedAtestado`. | `apps/android/.../PrescriptionRepositoryImpl.kt:45-65, 144, 393-438` | Brecha generada por **PR #914** (`e78690e`, 2026-11-28) sobre el mapper actualizado en **PR #903** (`7dbd2a2`) y **PR #905** (`a94d9f5`) | **Corregido** (`3af7677`, `75fe34b`) |
| **REG-05** | **Media** | **HTTP 403 en workspace clínico para pacientes de despacho + fuga de atestados Memed / string vacío `""` en renovación**: `verifyDoctorPatientAccess` omitía `pharmacy_dispatch_requests`; además `computePrescriptionRenewalStatus` usaba `item.generic_name ?? item.commercial_name` (que en ítems Memed con `generic_name: ""` descartaba el medicamento) y `GET /api/doctors/patients/[patientId]/prescriptions` no filtraba atestados puros de Memed. | `apps/web/src/lib/doctors/services/patient-clinical-workspace.ts:328-330, 424-470`; `apps/web/src/pages/api/doctors/patients/[patientId]/prescriptions.ts:43-46` | `5714aa3` — **PR #901** (`feat(web): build doctor clinical patient workspace for web and android`, 2026-11-27; tocado en `7dbd2a2` PR #903) | **Corregido** (`3af7677`, `75fe34b`) |
| **REG-06** | **Media** | **Historial de certificados BR no refrescaba al emitir/borrar desde Memed en `DoctorsPrescriptionsPage` y mostraba `"Paciente"` sin CPF/DNI para eventuales/BR**: PR #915 añadió atestados Memed a `GET /api/doctors/certificates` y refresco en `CertificateCreateModal.onMemedIssued`, pero omitió llamar `fetchCertificates()` en `MemedPrescriptionWidget` de `DoctorsPrescriptionsPage.tsx` y mantuvo el enriquecimiento de `GET /api/doctors/certificates` leyendo solo `patients(id, user_id, dni)` + `profiles` (sin `cpf`, `official_full_name` ni `patient_private_identities`). | `DoctorsPrescriptionsPage.tsx:1558, 1578`; `apps/web/src/pages/api/doctors/certificates/index.ts:204-225` | Exposición/omisión parcial en **PR #915** (`6b58d98`, 2026-11-28) sobre enriquecimiento preexistente (`761ef6f`, PR #855) | **Corregido** (`3af7677`, `75fe34b`) |
| **DEF-07** *(preexistente)* | **Crítica** | **Flujo Web AR de firma electrónica de certificados médicos bloqueado en `DoctorsPrescriptionsPage` y re-fetch de `/issue` por `onCreated` inestable**: `onCreated` ejecutaba `if (certificateCountry !== "BR") setShowCertificateModal(false)` inmediatamente al crearse el borrador; además `CertificateCreateModal.tsx:156` incluía `onCreated` (callback inline) en el `useEffect` de `GET /issue`, provocando re-fetches y reseteo de `setConfirmed(false)` ante cada re-render del padre (por ej. al resolver `fetchCertificates()`). | `apps/web/src/components/doctors/DoctorsPrescriptionsPage.tsx:1446-1454`; `apps/web/src/components/doctors/medical/CertificateCreateModal.tsx:139-156` | Preexistente en base `761ef6f` (**PR #855**, 2026-11-21); preservado sin detectar en PR #915 (`6b58d98`) | **Corregido** (`3af7677`, `75fe34b`) |
| **DEF-08** *(preexistente)* | **Alta** | **Fuga de Supabase Bearer JWT en `downloadUrl` de `/api/pharmacy/dispatch/[id]`, mezcla idiomática AR/BR y short-circuit `""` en títulos**: `candidateGuestToken = queryToken || bearerToken` se anexaba a `?token=...` incluso cuando la petición se autenticaba vía Supabase JWT; `reposo_laboral` devolvía `'Atestado médico'` en portugués para AR; y los títulos core usaban `??` crudo que se cortocircuitaba con `commercial_name: ""` (al igual que `patients/prescriptions/{index,[id]}.ts`). | `apps/web/src/pages/api/pharmacy/dispatch/[id].ts:110-124, 258, 277-289`; `apps/web/src/pages/api/patients/prescriptions/{index,[id]}.ts` | Preexistente en base `761ef6f` (**PR #855**, 2026-11-21) | **Corregido** (`3af7677`, `75fe34b`) |
| **DEF-09** *(preexistente / agravado)* | **Alta** | **Error HTTP 500 en `GET /api/patients/prescriptions/[id]` para recetas BR `memed-<uuid>` o IDs inválidos**: `GET /api/patients/prescriptions` emite `id: "memed-<uuid>"`, pero `[id].ts` pasaba el parámetro directo a `prescriptions.eq('id', prescriptionId)` sin parsear `memed-` ni validar UUID, produciendo `22P02` de PostgreSQL (HTTP 500). | `apps/web/src/pages/api/patients/prescriptions/[id].ts:94-103` | Preexistente en base `761ef6f` (**PR #855**; tocado en **PR #896** `0e9d3b8` sin agregar soporte `memed-` ni validación UUID) | **Corregido** (`3af7677`) |
| **DEF-10** *(preexistente)* | **Media** | **Nombre de medicamento omitido en `medical-history.service.ts` para ítems `snake_case`**: `buildMedicationName` consultaba `item.commercialName ?? item.genericName` mientras que el backend y Android guardan `commercial_name` / `generic_name`, cayendo al genérico `"Prescripcion medica"`. | `apps/web/src/lib/patients/services/medical-history.service.ts:96-106` | Preexistente en base `761ef6f` (**PR #855**, 2026-11-21) | **Corregido** (`3af7677`) |
| **REG-11** *(pendiente por restricción)* | **Alta** | **Certificado electrónico AR falla para pacientes invitados de farmacia QR (`patients.user_id IS NULL` sin `patient_private_identities`)**: PR #896 (`0e9d3b8`) agregó `pharmacy_dispatch_requests` al chequeo de acceso de la RPC `issue_electronic_medical_certificate` y PR #913 (`d7b0aee`) conectó `dispatch_request_id` al `POST /api/doctors/certificates`. Sin embargo, tanto `certificate-electronic-issuance.service.ts:60-69` como la RPC `issue_electronic_medical_certificate` (`20261126130000:236-245`) asumen que todo paciente con `user_id IS NULL` tiene fila en `patient_private_identities`, fallando con `eventual_patient_identity_not_found` / `certificate_identity_or_assets_incomplete` para invitados QR materializados por `20260922210000`. | `apps/web/src/lib/doctors/services/certificate-electronic-issuance.service.ts:60-69`; `supabase/migrations/20261126130000_fix_farmalink_commit_and_certificate_access.sql:236-245` | Inconsistencia entre **PR #896** (`0e9d3b8`, 2026-11-26) y **PR #913** (`d7b0aee`, 2026-11-28) | **No modificado** (requiere cambiar RPC de firma argentina `issue_electronic_medical_certificate`, restringido por mandato) |
| **PAR-12** *(brecha de paridad)* | **Media** | **Historial de atestados Memed BR ausente en médico Android**: `MedicalCertificateRepositoryImpl.getDoctorCertificates()` consulta solo `medical_certificates` por PostgREST; como `memed_prescriptions` solo es accesible con `service_role`, el médico BR en Android ve lista vacía tras emitir atestados en Memed (Web lo resolvió en PR #915 vía `GET /api/doctors/certificates`). | `apps/android/.../MedicalCertificateRepositoryImpl.kt:230-281` | Brecha de paridad expuesta tras **PR #915** (`6b58d98`, 2026-11-28) | **Documentado como pendiente** |

---

## 4. Correcciones realizadas y archivos modificados

Todas las correcciones fueron aplicadas en los commits **`3af767722bc7e260e21609cf6402c82432249ee0`** y **`75fe34b837ef862bce27141a3dd79cd9482cda28`** sobre la rama `audit/clinical-rx-regressions`, respetando estrictamente las restricciones (sin cambios a gobernanza Farmalink, firma argentina, gobernanza Memed, `versionCode`/`versionName`, ni migraciones SQL):

### Código de producción modificado (14 archivos)

1. **`apps/web/src/components/doctors/DoctorsPrescriptionsPage.tsx`**
   - Se eliminó `if (certificateCountry !== "BR") setShowCertificateModal(false)` en `CertificateCreateModal.onCreated` para que los médicos AR permanezcan en el modal y completen la revisión, firma electrónica y descarga del PDF.
   - Se reordenó la declaración de `certificateCountry`/`externalProviderEnabled`, se protegieron los `useEffect` de `renewFromId` y `requestedQuickAction` (sin fallthrough a modal invisible en BR cuando `externalProviderEnabled=false` o sin jurisdicción), y se evitó el short-circuit de `""` en el prefill de renovación.
   - Se eliminó `onFallbackToNativePrescription` de `MemedPrescriptionWidget`, se añadió `void fetchCertificates()` en `onPrescriptionSaved`/`onPrescriptionDeleted`, y se localizó a pt-BR el banner exclusivo de entrega Memed (`memedDelivery`).
2. **`apps/web/src/components/doctors/medical/CertificateCreateModal.tsx`**
   - Se estabilizó `onCreated` mediante `onCreatedRef` retirándolo del arreglo de dependencias del `useEffect` de `GET /api/doctors/certificates/[id]/issue`, evitando re-fetches y reseteos de `confirmed` cuando el padre re-renderiza tras `fetchCertificates()`.
3. **`apps/web/src/components/doctors/medical/MemedPrescriptionWidget.tsx`**
   - Se volvió opcional `onFallbackToNativePrescription?: () => void`, ocultando botones de fallback cuando no se provee y reemplazando el texto en español `"Continuar con receta nativa Autamedica"` por `"Voltar"` en pt-BR.
4. **`apps/web/src/components/doctors/calls/DoctorCallPage.tsx`**
   - Se eliminó `onFallbackToNativePrescription` de `MemedPrescriptionWidget` y se restringió el render de `<PrescriptionCreateModal>` a `!isBrazilianDoctor`, evitando el fallback BR hacia HTTP `409 br_requires_memed_provider`.
5. **`apps/web/src/components/doctors/calls/PostConsultationReport.tsx`**
   - Se consultó `/api/doctors/certificates?context=country` para enrutar médicos BR hacia `<MemedPrescriptionWidget>` (o `/doctors/prescriptions`) bloqueando `<PrescriptionCreateModal>` en BR y evitando HTTP `409 br_requires_memed_provider`, mientras AR mantiene su flujo intacto.
6. **`apps/web/src/pages/api/patients/prescriptions/index.ts`**
   - Se exportó y conectó `isPureMemedAtestado(provider)` que detecta atestados puros aunque `memed-event.ts` persista `medication_name: 'Atestado médico Memed'`, preservando documentos mixtos (medicamentos + atestado).
   - Se reemplazó `??` crudo por `asText(...)` en `mapCore` para que `commercial_name: ""` no oculte `generic_name`.
7. **`apps/web/src/pages/api/patients/prescriptions/[id].ts`**
   - Se agregó validación de UUID (HTTP `400 invalid_prescription_id` en lugar de `500`), soporte completo para `memed-<uuid>` con verificación de propiedad y elegibilidad de entrega PDF, y `asText(...)` en `mapRowToPatientDTO`.
8. **`apps/web/src/pages/api/pharmacy/dispatch/[id]/documents/[docId].ts`**
   - Se reemplazó `redirect: 'error'` (incompatible con Cloudflare `workerd`) por `fetchMemedPdfBytes` con `redirect: 'manual'` (máx. 3 saltos), validación HTTPS estricta (con normalización de punto final en hostname) contra allowlist de Memed/CDN (`memed.com.br`, `memed.com`, `amazonaws.com`, `cloudfront.net`, `googleapis.com`), límite de 25 MB y verificación `%PDF-`.
   - Se actualizó `findMemedPdfUrl` a búsqueda recursiva (`digital_link_data` → `provider_data`) para resolver payloads JSON:API anidados como `digital_link_data.pdf.data.attributes.url`.
9. **`apps/web/src/pages/api/pharmacy/dispatch/[id].ts`**
   - Se separó `isGuestTokenAuthorized` de `isAuthorized` para anexar `?token=...` únicamente cuando se valida un guest token criptográfico (eliminando la fuga de JWT Bearer de Supabase).
   - Se agregó resolución `firstNonEmpty` (soportando `snake_case` y evitando short-circuit con `""`) en títulos core y localización por `care_country` (`'Atestado médico'` en BR vs `'Certificado médico'` en AR).
10. **`apps/web/src/pages/api/doctors/certificates/index.ts`**
    - Se enriqueció `GET /api/doctors/certificates` con `patients.cpf`, `patients.official_full_name` y `patient_private_identities` (con prioridad country-aware `cpf` en BR vs `dni` en AR y degradación segura no fatal).
11. **`apps/web/src/lib/doctors/services/patient-clinical-workspace.ts` y `apps/web/src/pages/api/doctors/patients/[patientId]/prescriptions.ts`**
    - Se agregó `pharmacy_dispatch_requests` (`matched`, `in_call`, `completed`) a `verifyDoctorPatientAccess`.
    - Se corrigió `computePrescriptionRenewalStatus` para evitar short-circuit con `generic_name: ""` (ítems Memed) y se exportó `isPureMemedAtestadoClinicalData` para excluir atestados puros de Memed del listado de recetas renovables del workspace.
12. **`apps/web/src/lib/patients/services/medical-history.service.ts`**
    - Se exportó y corrigió `buildMedicationName` para priorizar `commercial_name` / `generic_name` (`snake_case`) además de `commercialName` / `genericName`.
13. **`apps/android/app/src/main/java/com/autamedica/android/data/repository/PrescriptionRepositoryImpl.kt`**
    - Se extrajo y corrigió `internal fun isPureMemedAtestado(provider: JsonObject?): Boolean` usando casts seguros `as? JsonPrimitive` (también en `memedString`) para evitar excepciones ante JSON malformado.
    - Se reemplazó el fallback español `"Prescripción Memed"` por `"Receita digital Memed"` y se agregó mapeo amigable en pt-BR para `"br_requires_memed_provider"`.

### Pruebas de regresión agregadas o actualizadas (9 archivos)

- `apps/web/src/pages/api/patients/prescriptions/index.test.ts` (+6 casos: `isPureMemedAtestado` y `mapCore` con `commercial_name: ""`)
- `apps/web/src/pages/api/patients/prescriptions/[id].test.ts` (nuevo: 4 casos `memed-<uuid>`, 403 cross-patient, 400 UUID inválido y fallback `commercial_name: ""`)
- `apps/web/src/pages/api/pharmacy/dispatch/[id].test.ts` (+2 casos: no-fuga de Supabase Bearer JWT, localización AR y fallback `commercial_name: ""`)
- `apps/web/src/pages/api/pharmacy/dispatch/[id]/documents/[docId].test.ts` (nuevo: 3 casos: `redirect: 'manual'` con S3 allowlist, bloqueo de host malicioso y resolución anidada `digital_link_data.pdf.data.attributes.url`)
- `apps/web/src/pages/api/doctors/certificates/index.test.ts` (+1 caso: enriquecimiento de pacientes eventuales BR desde `patient_private_identities` y registrados BR desde `patients.cpf`/`official_full_name`)
- `apps/web/src/lib/doctors/services/patient-clinical-workspace.test.ts` (+2 casos: `verifyDoctorPatientAccess` vía `pharmacy_dispatch_requests`, fallback `generic_name: ""` y `isPureMemedAtestadoClinicalData`)
- `apps/web/src/lib/patients/services/medical-history.service.test.ts` (+1 caso `buildMedicationName` con `snake_case`)
- `apps/web/src/lib/doctors/services/certificate-memed-handoff.test.ts` (ampliado: contrato UI para `DoctorsPrescriptionsPage`, `DoctorCallPage`, `MemedPrescriptionWidget`, `CertificateCreateModal` `onCreatedRef` y `PostConsultationReport` BR)
- `apps/android/app/src/test/java/com/autamedica/android/data/repository/MemedAtestadoFilterTest.kt` (nuevo: 5 tests unitarios Kotlin para `isPureMemedAtestado`, incluyendo campos no primitivos)

---

## 5. Pruebas ejecutadas y resultados

### A. Validado localmente tras el commit final (`75fe34b`)

| Suite / Comando | Resultado | Detalle real observado |
| :--- | :--- | :--- |
| `node scripts/ci/check-boundary-contracts.mjs` | **PASS** | 27 Edge Functions, 322 funciones SQL, 807 PostgREST `.select()`, 1434 filtros/órdenes Web, 154 formatted Android strings, 125 `Columns.list()`, 297 archivos Kotlin: **ALL BOUNDARY CONTRACTS PASSED**. |
| `pnpm --filter @autamedica/web exec eslint <17 archivos Web modificados/nuevos>` | **PASS** | **0 errores, 0 warnings**. |
| `pnpm --filter @autamedica/web exec tsc --noEmit` | **PASS** | **0 errores de TypeScript** en todo `@autamedica/web`. |
| Vitest focalizado (`patients/prescriptions/`, `pharmacy/dispatch/`, `doctors/certificates/`, `patient-clinical-workspace.test.ts`, `medical-history.service.test.ts`, `certificate-memed-handoff.test.ts`) | **PASS** | **17/17 archivos, 141/141 tests PASS**. |
| Vitest clínico ampliado (`src/lib/prescriptions/`, `src/pages/api/doctors/prescriptions/`, `src/pages/api/verify/`, `src/middleware.test.ts`) | **PASS** | **31/32 archivos (419/420 tests)** en primera corrida + **`pdf-prescription.service.test.ts` (7/7 tests PASS)** en ejecución directa (1 test superó 5000ms bajo carga paralela de CPU): total **49/49 archivos, 561/561 tests PASS** en esta ronda (más **977/977** verificados sobre la ronda previa `3af7677`). |

### B. Resultados de GitHub Actions CI revisados (`gh run list` sobre `main` @ `44aebdb`)

Todos los workflows recientes sobre `main` (`44aebdb`, PR #916) finalizaron en **`success`**:
- `CI` (#46168868939) — `success`
- `Android CI` (#46168868916) — `success`
- `Farmalink contract + PDF regression tests (mock only)` (#46168868922) — `success`
- `Security` (#46168868950) — `success`
- `Production Deploy` (#46168868968) — `success`
- `📱 Android Release & Play Store (Auto-Triggered)` (#46168868991) — `success`

*(Nota: estos runs corresponden a `main` @ `44aebdb`. La rama `audit/clinical-rx-regressions` se valida en GitHub Actions mediante su Pull Request; regla operativa: no se compila localmente y ningún PR queda abierto — se absorbe o se cierra).*

### C. No validable en este entorno local (dependencias externas / herramientas ausentes)

1. **Gradle / JUnit / Robolectric de Android (`./gradlew testDebugUnitTest`)**: `/usr/lib/android-sdk` solo contiene `platform-tools` (sin `platforms/` ni `build-tools/`), y no hay `local.properties` con SDK configurado. Por lo tanto, los cambios Kotlin en `PrescriptionRepositoryImpl.kt` y el nuevo `MemedAtestadoFilterTest.kt` **no fueron compilados ni ejecutados localmente**; requieren ejecución en `Android CI`.
2. **Tests Deno de Edge Functions (`supabase/functions/tests/`)**: `deno` no está instalado en este contenedor.
3. **Pruebas E2E Playwright/Patchright y flujos en vivo contra proveedores externos**: no se ejecutaron pruebas contra credenciales reales de Farmalink/RCTA, Memed (sandbox/producción), CFM, VIDaaS/ICP-Brasil, RENAPER/SISA, ni Cloudflare Workers (`workerd`) desplegado.
4. **Tests de RLS contra PostgreSQL local (`pnpm test:rls`)**: no hay instancia local de Supabase/Postgres (`127.0.0.1:54322`) activa.

---

## 6. Riesgos y pendientes

1. **[Alto — pendiente de aprobación sobre firma AR] Certificados electrónicos AR para invitados de farmacia QR (`REG-11`)**:
   - Actualmente un médico AR que atiende a un invitado QR (`patients.user_id IS NULL` sin fila en `patient_private_identities`) puede crear el borrador (`POST /api/doctors/certificates` con `dispatch_request_id`), pero fallará al intentar firmarlo electrónicamente (`/issue` → `eventual_patient_identity_not_found`).
   - **Acción recomendada (con aprobación explícita)**: extender de forma coordinada `loadElectronicCertificateSource` y la RPC `issue_electronic_medical_certificate` para resolver `official_full_name`/`dni` o los datos validados del registro de `pharmacy_dispatch_requests` cuando el certificado esté vinculado por `dispatch_request_id` (sin relajar ningún requisito de firma electrónica ni snapshot SHA-256).
2. **[Medio — paridad Android BR] Historial de atestados Memed BR en médico Android (`PAR-12`)**:
   - `MedicalCertificateRepositoryImpl.getDoctorCertificates()` no muestra atestados emitidos en Memed porque lee directo de PostgREST (`medical_certificates`) y `memed_prescriptions` es solo `service_role`.
   - **Acción recomendada**: hacer que médicos BR en Android consuman `GET /api/doctors/certificates` (con `Authorization: Bearer`) o una RPC `SECURITY DEFINER` acotada al `doctor_id` autenticado, replicando la proyección honesta (`signature_verified=false`) implementada en Web PR #915.
3. **[Medio — cobertura CI obligatoria] Compilación y tests Android**:
   - Antes de mergear `audit/clinical-rx-regressions`, es obligatorio ejecutar `Android CI` (`./gradlew testDebugUnitTest`) para compilar y correr `PrescriptionRepositoryImpl.kt` + `MemedAtestadoFilterTest.kt`.
4. **[Medio — consistencia de acceso médico-paciente y post-consulta BR]**:
   - `doctorHasPatientAccess` (`apps/web/src/lib/doctors/lib/resolve-room.ts:243-297`) y `supabase/functions/issue-prescription/index.ts:127-140` aún no incluyen `patient_private_identities` directamente (dependen de `patient_care_team` activo).
   - ~~`PostConsultationReport.tsx` abría `<PrescriptionCreateModal>` para médicos BR~~ — **resuelto en `75fe34b`** (enruta a `MemedPrescriptionWidget` en BR).
5. **[Bajo — higiene de tests en `GET /api/doctors/certificates`]**:
   - El enriquecimiento con `patient_private_identities` en `certificates/index.ts` tiene degradación segura no fatal (para no romper mocks existentes), pero conviene añadir un test dedicado que verifique el llenado real de `patientName` y `patientDni` desde `patient_private_identities` y `patients.cpf`.

---

## 7. Conclusión: **GO CONDICIONADO**

Se emite dictamen **GO CONDICIONADO** para la rama `audit/clinical-rx-regressions` (NO-GO directo a producción sin completar las condiciones previas):

### Condiciones obligatorias antes de merge / release

1. **Ejecutar CI remoto completo sobre `audit/clinical-rx-regressions`** — en particular **`Android CI` (`./gradlew testDebugUnitTest`)** para compilar y validar `PrescriptionRepositoryImpl.kt` y `MemedAtestadoFilterTest.kt`, junto con `CI`, `Farmalink contract + PDF regression tests` y `Security`.
2. **Smoke test en staging/preview sobre Cloudflare Workers (`workerd`)** verificando:
   - Emisión y firma electrónica completa de un certificado AR en Web (`DoctorsPrescriptionsPage` → `CertificateCreateModal` → `GET/POST /issue` → descarga PDF).
   - Emisión de receta y atestado puro en Memed BR verificando separación en feeds del paciente (Web y Android), detalle `GET /api/patients/prescriptions/memed-<uuid>`, y descarga PDF de invitado en `/api/pharmacy/dispatch/[id]/documents/memed-<uuid>` (confirmando que `redirect: 'manual'` resuelve el PDF en `workerd`).
3. **Decisión de producto/compliance sobre `REG-11` y `PAR-12`**:
   - Si el piloto actual incluye certificados médicos AR para pacientes invitados QR sin cuenta, resolver `REG-11` con aprobación explícita de cambios sobre la RPC de firma argentina antes de habilitar ese botón en llamadas QR AR.
   - Planificar la paridad de historial de atestados Memed BR en médico Android (`PAR-12`) en el próximo corte móvil.

---

### Identificadores de entrega

- **Rama**: `audit/clinical-rx-regressions` (base `origin/main` @ `44aebdb`)
- **Commits de correcciones y tests**: `3af767722bc7e260e21609cf6402c82432249ee0`, `75fe34b837ef862bce27141a3dd79cd9482cda28`
- **Validación**: GitHub Actions sobre el Pull Request de esta rama (sin compilación local).
