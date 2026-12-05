# QA Diagnóstico PR #7 — chore(qa): diagnosticar falla de constraint pharmacist en BD y módulos clínicos mock sin persistencia

- **Run QA:** `QA-RUN-20261203-064657Z`
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
1) En producción falla la creación de usuarios farmacéuticos porque el trigger `handle_new_user()` inserta `role = 'pharmacist'` contra un constraint `chk_profiles_role` desalineado (`SQLSTATE 23514`); 2) Seis módulos/ViewModels de paciente operan exclusivamente con mocks o spinners locales en memoria sin persistencia real en Supabase ni rutas activas.

## Ubicación de los archivos
- `supabase/migrations/20260222000000_baseline_remote.sql` — L2544 (`chk_profiles_role` original sin `pharmacist`)
- `supabase/migrations/20261121015000_pharmacy_country_isolation_p0.sql` — L103-L106 (ampliación de `chk_profiles_role` a verificar aplicación en prod)
- `supabase/migrations/20261120234500_quarantine_new_pending_doctor_accounts.sql` — `handle_new_user()` trigger de alta de perfiles
- `apps/android/app/src/main/java/com/autamedica/android/presentation/patients/community/PatientCommunityViewModel.kt` — L35-L95 (posts solo en memoria; desaparecen al salir)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/patients/community/PatientCommunityScreen.kt` — L44-L96 (UI de publicación sin estado de error de red)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/patients/psychiatry/PsychiatryIntakeViewModel.kt` — L38-L42 (`submitIntake()` simula éxito instantáneo sin backend)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/patients/reports/ConsultationReportsViewModel.kt` — L35-L60 (informes hardcoded falsos `Dr. Silva` / `Dra. Gómez`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/patients/reproductive/ReproductiveHealthViewModel.kt` — L1-L32 (`Contatar` abre diálogo spinner infinito sin despacho real)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/health/AdverseEventsViewModel.kt` — L1-L31 (formulario local sin envío ni persistencia)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/patients/psychiatry/TdahEvaluationViewModel.kt` — L33-L60 (cálculo local con `delay(1200)` sin persistencia)
- `apps/android/app/src/main/java/com/autamedica/android/navigation/AppNavHost.kt` — Rutas `Consent`, `AdverseEvents`, `TdahEvaluation` sin navegación desde Home

## Consecuencia para el usuario
No es posible registrar cuentas de farmacia en producción (`23514`); pacientes ven supuestos informes de consultas pasadas inexistentes, creen haber enviado su admisión psiquiátrica o publicado en Comunidad cuando todo se pierde al cerrar la pantalla, y en urgencia de Salud Reproductiva el botón `Contatar` queda girando indefinidamente sin conectar con ningún profesional.

## Evidencia observada
- APK v1.2.48: `Comunidade` post `Teste QA Comunidade` desaparece tras reingreso; `Psiquiatría` confirma análisis sin red; `Contatar` spinner infinito; `Relatórios` muestra `Dr. Silva`; `PRE-004` `QA_PHARMACY` `23514`.
