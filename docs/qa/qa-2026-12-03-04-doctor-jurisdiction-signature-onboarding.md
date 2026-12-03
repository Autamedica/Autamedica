# QA Diagnóstico PR #4 — chore(qa): diagnosticar cruce regulatorio AR/BR y validación errónea en Firma, Certificados y Onboarding

- **Run QA:** `QA-RUN-20261203-064657Z`
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
La UI médica deriva términos regulatorios (`CPF`/`CRM`/`UF`) desde `values-pt-rBR` en vez de `care_country`: 1) `DoctorSignatureScreen` muestra `CPF`/`CRM` bajo `SISA/REFEPS` y rechaza a médicos AR con `Informe um CRM válido com UF`; 2) `EventualPatientDniSelectorCard` pide `CPF` a médicos AR en recetas/certificados/órdenes mientras `+ Paciente externo` pide `DNI (7-8 dígitos)`; 3) `CreateCertificateScreen` titula `Verificação de CRM Pendente` sobre `SISA/REFEPS` y `calculateEndDate` calcula `-1` día; 4) `DoctorOnboardingViewModel` carga nombre/apellido/teléfono vacíos y `DoctorOnboardingClient` valida en español; 5) `QA_DOCTOR_PENDING_BR` tiene `MN PENDING-...` y entra al flujo argentino.

## Ubicación de los archivos
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/signature/DoctorSignatureScreen.kt` — L968-L1040 (`OfficialLicenseVerificationCard` usa `signature_label_dni`/`signature_label_license`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/signature/DoctorSignatureViewModel.kt` — L154-L172, L405-L418 (`R.string.signature_error_invalid_license` traducido en BR como CRM/UF)
- `apps/android/app/src/main/res/values-pt-rBR/strings_doctor_clinical_ops.xml` — L25 (`CPF do profissional médico`), L34 (`Informe um CRM válido com UF`), L97 (`Verificação de CRM Pendente`)
- `apps/android/app/src/main/res/values-pt-rBR/strings_consult_docs.xml` — L55 (`Emitir por CPF avulso`)
- `apps/android/app/src/main/res/values-pt-rBR/strings_doctor_rx_orders.xml` — L75 (`CRM: %1$s ...`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/components/EventualPatientDniSelectorCard.kt` — Selector compartido que expone términos `CPF` en cuentas AR sobre idioma PT
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/certificates/CreateCertificateScreen.kt` — L101-L116, L641-L710
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/certificates/DoctorCertificatesViewModel.kt` — L667-L673 (`calculateEndDate`: `days - 1` muestra `2026-12-04` al seleccionar `48 horas (2 dias)`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/onboarding/DoctorOnboardingScreen.kt` — Formulario de solicitud profesional
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/onboarding/DoctorOnboardingViewModel.kt` — L54-L90 (toma nombre/teléfono vacíos de Auth metadata en vez de `profiles`)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/DoctorOnboardingClient.kt` — L62 (`"El nombre es obligatorio"` hardcoded)
- `apps/android/app/src/main/java/com/autamedica/android/domain/model/RegulatoryJurisdictionCopy.kt` — L19-L82 (resolución de jurisdicción AR/BR según prefijo `MN` vs `care_country`)

## Consecuencia para el usuario
Médicos argentinos con teléfono en portugués ven pedidos de `CPF`/`CRM` y no pueden validar su matrícula SISA/REFEPS porque el sistema les exige un CRM brasileño con UF; médicos brasileños con matrícula pendiente `MN` terminan dentro del flujo argentino (Vademécum/Decreto 63/2024) en vez de Memed; y al abrir Onboarding deben reescribir sus datos personales.

## Evidencia observada
- APK v1.2.48: `Validar matrícula no SISA/REFEPS` -> `Informe um CRM válido com UF`; `QA_DOCTOR_PENDING_BR` -> `Decreto 63/2024`.
