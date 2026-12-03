# QA Diagnóstico PR #9 — chore(qa): diagnosticar bloqueo de CPF avulso BR/Memed, Plantão AR 42501 y desconexión eventual/clínica

- **Run QA:** `QA-RUN-20261203-064657Z` (Olas 4 / 4B–4F sin límites)
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
1) **Bloqueo matemático de `+ Emitir por CPF avulso` en Brasil (y de Memed BR):** `EventualPatientDniSelectorCard` solo pide CPF, sexo y contacto (sin `Nome completo`), pero el endpoint `/api/doctors/patients/eventual` solo auto-resuelve nombres vía RENAPER en Argentina; para cualquier CPF brasileño nuevo deja `resolvedFullName` vacío y rechaza con `400 VALIDATION` (`'No se pudo vincular por DNI (VALIDATION)'`), impidiendo lanzar Memed;
2) **Contrato duplicado y pacientes externos desconectados del selector:** `+ Paciente externo` (`DoctorPatientWorkspaceRepositoryImpl.registerExternalPatient`) y `+ Emitir por CPF avulso` (`PrescriptionRepositoryImpl.registerOrLookupEventualPatient`) llaman ambos a `/api/doctors/patients/eventual`, donde `eventual.ts` permite crear pacientes a médicos no aprobados mientras `Selecionar paciente` (`GET /api/doctors/patients`) no los encuentra y `MedicalCertificateRepositoryImpl` luego bloquea la emisión (`'El médico no tiene acceso clínico verificado al paciente'`);
3) **Plantão inmediato AR sigue devolviendo `SQLSTATE 42501` en producción pese al PR `#959`:** al enviar un caso AR válido en `PharmacyIntakeScreen`, la aplicación recibe `SQLSTATE 42501` (`'O serviço de plantão encontrou um erro interno de permissões...'`), mientras Brasil devuelve `'Nenhum médico disponível no momento'`;
4) **Validación SISA/CFM inoperante con errores crudos o mixtos:** SISA con dígitos numéricos exactos (`99887701`) devuelve `'Error interno al verificar la matricula.'` y CFM BR devuelve `'cfm_license_not_verified'`.

## Ubicación de los archivos
- `apps/web/src/pages/api/doctors/patients/eventual.ts` — L153-L161 (admite médicos pendientes con `active === true`), L178-L294 (auto-resolución RENAPER solo AR; BR falla `VALIDATION` si falta `fullName`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/components/EventualPatientDniSelectorCard.kt` — Componente compartido Recetas/Atestados/Órdenes sin campo `Nome completo` en BR y con mensajes `DNI` en portugués
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/PrescriptionRepositoryImpl.kt` — L888-L965 (`registerOrLookupEventualPatient()` duplicado respecto a `DoctorPatientWorkspaceRepositoryImpl`)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/DoctorPatientWorkspaceRepositoryImpl.kt` — L253-L320 (`registerExternalPatient()` contra el mismo endpoint `/api/doctors/patients/eventual` con distinta validación)
- `apps/web/src/pages/api/doctors/patients/index.ts` — Búsqueda remota de `Selecionar paciente` desconectada de altas eventuales recientes
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/MedicalCertificateRepositoryImpl.kt` — L420-L425 (rechaza tras completar todo el formulario: `'El médico no tiene acceso clínico verificado al paciente'`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/pharmacy/PharmacyIntakeViewModel.kt` — L525, L875-L925 (`SQLSTATE 42501` en Plantão AR pese al PR `#959`)
- `supabase/migrations/20261202231000_guardia_patient_care_country_backfill_and_audit.sql` — Migración de PR `#959` no efectiva en producción para `create-pharmacy-dispatch` AR
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/signature/DoctorSignatureScreen.kt` — Errores `Error interno al verificar la matricula.` (AR SISA) y `cfm_license_not_verified` (BR CFM)

## Consecuencia para el usuario
Médicos en Brasil no pueden emitir recetas digitales por CPF avulso en Memed; médicos en Argentina agregan un paciente externo por `/eventual`, lo ven en su directorio y el sistema luego lo oculta en `Selecionar paciente` o les falla el certificado al final en español mezclado; y ningún paciente argentino puede solicitar atención de guardia inmediata (`SQLSTATE 42501`).

## Evidencia observada
- APK v1.2.48: `WAVE4D_LIVE/03_br_memed_bound/01_after_vincular.png` (`No se pudo vincular por DNI (VALIDATION)`), `WAVE4D_LIVE/wave4d_report.json` (`Sem resultados autorizados` en `Selecionar destinatário`), `WAVE4E_LIVE/03_ar_immediate_server/01_after_submit.png` (`erro interno de permissões`), `WAVE4F_LIVE/02_cert/01_after.png` (`El médico no tiene acceso clínico verificado`), `WAVE4C_LIVE/04_ar_sisa_digits/01_after_validate.png` y `06_br_doctor_sig/02_after_validate_tap.png`.
