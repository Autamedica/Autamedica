# QA Diagnóstico PR #1 — chore(qa): diagnosticar vademécum clínico AR y RPC sin desplegar en producción

- **Run QA:** `QA-RUN-20261203-064657Z`
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
La búsqueda de medicamentos en el Vademécum clínico Guardia (AR) falla en producción con `HTTP 404 NOT_FOUND` (`Requested function was not found` en UI) y la RPC `search_vademecum_ingredients` devuelve `PGRST202`, además de fallback UI hardcoded en español.

## Ubicación de los archivos
- `supabase/functions/ar-vademecum-clinical/index.ts` — L248, L286 (Edge Function no desplegada en producción `qxjjrpksmwwrmubhvjew`)
- `supabase/migrations/20261202153500_create_clinical_vademecum_guardia.sql` — L722, L790-L791 (RPC `search_vademecum_ingredients` ausente en esquema remoto)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/PrescriptionRepositoryImpl.kt` — L1510 (llamada RPC `search_vademecum_ingredients`)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/ClinicalVademecumRepositoryImpl.kt` — Invocación a Edge Function `ar-vademecum-clinical`
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/prescriptions/ClinicalVademecumViewModel.kt` — L92 (búsqueda y propagación del mensaje de error)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/prescriptions/ClinicalVademecumSection.kt` — Panel `Vademécum clínico` donde se muestra el error
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/prescriptions/CreatePrescriptionScreen.kt` — L395-L414, L938 (`Sin medicamento seleccionado` hardcoded)

## Consecuencia para el usuario
En Argentina ningún médico puede buscar, validar ni seleccionar medicamentos desde `Emitir Receita Digital`; cualquier búsqueda (ej. `enalapril`) muestra el error técnico `Requested function was not found` y bloquea la emisión de recetas clínicas AR en la APK publicada (`v1.2.48`).

## Evidencia observada
- APK v1.2.48 (`CreatePrescriptionScreen`: búsqueda `enalapril` -> banner rojo `Requested function was not found`) y preflight HTTP 404 en prod.
