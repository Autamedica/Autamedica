# QA Diagnóstico PR #3 — chore(qa): diagnosticar falsa habilitación médica en Órdenes y permiso excesivo a médicos pendientes

- **Run QA:** `QA-RUN-20261203-064657Z`
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
Un médico con estado `pending` (`MN PENDING-...`): 1) Ve el banner azul `Habilitação Médica Ativa` en `CreateMedicalOrderScreen` porque la rama `isEligible == false` renderiza `R.string.cert_reg_active_title` y `DoctorMedicalOrdersViewModel.createOrder()` carece de precheck regulatorio; 2) Puede acceder al switch `Plantão Farmácia` en `DoctorAgendaScreen`; 3) Recibe `HTTP 200` en `GET /api/doctors/patients` porque `resolveRole()` no exige `verification_status == 'approved'`.

## Ubicación de los archivos
- `apps/web/src/pages/api/doctors/patients/index.ts` — L19-L41, L79-L83 (`resolveRole()` admite `doctor` sin verificar aprobación)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/medicalorders/CreateMedicalOrderScreen.kt` — L286-L336 (L323 usa `R.string.cert_reg_active_title` en `else` de `isEligible`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/medicalorders/DoctorMedicalOrdersViewModel.kt` — L369-L421 (`createOrder()` sin validar `requiresMissingLicenseClientBlock` ni jurisdicción)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/agenda/DoctorAgendaScreen.kt` — Tarjeta `Plantão Farmácia` visible y operable sin estado aprobado

## Consecuencia para el usuario
El médico no aprobado recibe información engañosa haciéndole creer que su matrícula está activa (`Habilitação Médica Ativa` con `CRM: PENDING-368b9557`), pierde tiempo redactando órdenes hasta fallar al enviar, ve controles de guardia farmacéutica habilitados y supera el control RBAC de listado en `/api/doctors/patients`.

## Evidencia observada
- APK v1.2.48 en `QA_DOCTOR_PENDING_AR`: `Novo Pedido Médico` muestra `Habilitação Médica Ativa`; Wave 1 `SEC-01-03`/`SEC-07-03` HTTP 200.
