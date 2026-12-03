# QA Diagnóstico PR #10 — chore(qa): diagnosticar desalineación AR/BR en Portal Web Médico, códigos crudos en Guardia y paridad Android/Web

- **Run QA:** `QA-RUN-20261203-064657Z` (Ola 5 PC Web `https://doctor.autamedica.com` + Android `v1.2.48`)
- **Commit base:** `origin/main` `540b478`
- **Alcance:** Diagnóstico únicamente (ubicación de archivos + consecuencia al usuario, sin cambios de código).

## Problema encontrado
Las pruebas cruzadas en vivo entre la web médica (`https://doctor.autamedica.com` sobre `DESKTOP-LHD28G2`) y Android (`v1.2.48`) con `QA_DOCTOR_PENDING_BR` (`care_country='BR'`, `CRM-BA 123456`, `Clínica Médica`) mostraron:
1) **Cruce regulatorio AR/BR en Perfil y Contabilidad Web:** `/doctors/perfil` carga `Argentina` y provincias argentinas + SISA/REFEPS en una cuenta BR y deja `Especialidad` vacía porque `Clínica Médica` no está en el `<select>`; `/doctors/accounting` muestra `Monotributo / CUIT` junto a `Honorários e repasses` en portugués;
2) **Guardia web expone códigos técnicos crudos:** `useDoctorOnDuty` mantiene habilitado `Iniciar guardia` cuando `queue` devolvió `403` y muestra al usuario `doctor_pending_clinical_approval` y `doctor_duty_change_not_authorized`; además aparece banner `Mais tarde / Atualizado ahora` en portugués sobre el portal español;
3) **Exámenes web sin aviso de pendiente:** `/doctors/medical-orders` no advierte que la matrícula sigue pendiente de verificación (mismo vacío UX que Android `CreateMedicalOrderScreen`);
4) **Contratos inconsistentes Web vs Android en Eventual BR y Comunidad:** Web `Nueva prescripción` -> `Nuevo paciente` pide `Nombre completo *` y crea eventual BR (`POST /api/doctors/patients/eventual` -> `201`) antes del bloqueo esperado `403 verified_brazilian_license_required` en `memed-token`, mientras Android (`EventualPatientDniSelectorCard`) omite el nombre y rompe con `400 VALIDATION`; y Web `Comunidad` consulta `/api/doctors/community/posts` (`200`, 13 posts reales), mientras Android (`PatientCommunityViewModel`) sigue usando un mock en memoria.

## Ubicación de los archivos
- `apps/web/src/components/doctors/ProfileForm.tsx` — Preselección de `Argentina`, provincias AR y SISA/REFEPS para médico BR + `<select>` de especialidad sin `Clínica Médica`
- `apps/web/src/components/doctors/DoctorsAccountingPage.tsx` — L600 (`Monotributo o Responsable Inscripto / CUIT` visible para médico BR junto a `Honorários e repasses`)
- `apps/web/src/hooks/doctors/useDoctorOnDuty.ts` — L50, L74, L232 (propaga mensajes crudos de error `doctor_pending_clinical_approval` y `doctor_duty_change_not_authorized`)
- `apps/web/src/pages/api/doctors/on-duty/queue.ts` — L30 (`403 FORBIDDEN doctor_pending_clinical_approval`)
- `apps/web/src/pages/api/doctors/on-duty/toggle.ts` — L57 (`403 FORBIDDEN doctor_duty_change_not_authorized` sin deshabilitar botón previo en UI)
- `apps/web/src/components/doctors/DoctorsMedicalOrdersPage.tsx` — Sin banner informativo de verificación pendiente en `/doctors/medical-orders`
- `apps/web/src/pages/api/doctors/prescriptions/memed-token.ts` — L98 (`403 verified_brazilian_license_required` para BR no verificado)
- `apps/web/src/components/doctors/medical/MemedPrescriptionWidget.tsx` — L102 (manejo de `verified_brazilian_license_required` en drawer BR)
- `apps/web/src/components/doctors/DoctorCommunityPage.tsx` — Consume API real `/api/doctors/community/posts` (13 posts persistidos), a diferencia del mock en Android
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/components/EventualPatientDniSelectorCard.kt` — Omite `Nome completo *` que sí exige Web para eventuales BR
- `apps/android/app/src/main/java/com/autamedica/android/presentation/patients/community/PatientCommunityViewModel.kt` — L35-L95 (implementación mock en memoria frente a la API real existente en Web)

## Consecuencia para el usuario
Un médico brasileño que ya completó su alta desde Android entra a su perfil o contabilidad web y ve formularios argentinos (`Argentina`, `CUIT`, `Monotributo`, `SISA`) con su especialidad borrada; ve textos técnicos crudos como `doctor_pending_clinical_approval` o `doctor_duty_change_not_authorized` al tocar guardia; mientras en Android falla al vincular pacientes BR eventuales que en Web sí funcionan y pierde sus publicaciones en Comunidad que en Web sí tienen backend.

## Evidencia observada
- Playwright CDP vivo sobre `https://doctor.autamedica.com` (`DESKTOP-LHD28G2`) con `QA_DOCTOR_PENDING_BR`: `GET /api/doctors/on-duty/queue -> 403`, `POST /api/doctors/on-duty/toggle -> 403`, `POST /api/doctors/patients/eventual -> 201`, `POST /api/doctors/prescriptions/memed-token -> 403`, `GET /api/doctors/community/posts -> 200 (13 posts)`, `/doctors/perfil` (`country='argentina'`, `specialty=''`) y `/doctors/accounting` (`Monotributo`).
