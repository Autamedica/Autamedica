# Checkpoint de sesión — 2026-12-02

## Estado de trabajo

- Fuente leída: Goodman & Gilman, 14.ª edición, PDF local, 2.983 páginas.
- Alcance de extracción: capítulos 29–37 y apéndices relevantes.
- Dataset maestro: 22 perfiles, 25 relaciones de interacción, 85 evidencias y 29 entidades de endpoint tipadas.
- Validadores locales: PASS en lote 1, lote 2 y ensamblado maestro.
- Estado clínico: 0 perfiles revisados/aprobados por profesional; todos los registros siguen EXTRACTED_REVIEW_REQUIRED.

## Ubicación

`docs/clinical/vademecum-ar-goodman14/`

Archivo principal: `pilot-master-draft.json`
Manifiesto: `pilot-master-manifest.json`
Brechas de integración: `implementation-gaps.md`
Validación: `validate_master.py`

## Límites y decisiones

- No se creó ni ejecutó SQL; no hubo escrituras Supabase.
- No se desplegó Edge Function ni se creó PR/commit.
- El scaffold Android permanece sin backend acreditado. Se identificó que el botón de agregar permitía continuar sin evaluación; el gate fue corregido localmente para exigir evaluación publicada, completa y correspondiente al paciente/candidato. No integrado ni validado por compilación.
- No inferir que ausencia de interacción significa seguridad.
- No inferir aprobación ANMAT, prospecto argentino ni disponibilidad comercial desde Goodman.
- Mantener PAMI comercial separado del dominio clínico.
- Mantener medicamentos BR/Memed/Farmalink sin cambios.
- Mantener Android `versionCode 57`, `versionName 1.2.47`.

## Siguiente bloque de trabajo

1. Completar extracción de cardiología y renal en áreas todavía no cubiertas.
2. Verificar la edición/cita y el contexto de cada pauta, evitando dosis universales.
3. Normalizar principios activos, sales, combinaciones y formas.
4. Preparar expediente de revisión clínica por afirmación.
5. Después de revisión, cruzar prospectos ANMAT autorizados y catálogo comercial local.
6. Solo tras aprobación, definir modelo SQL/RPC/RLS/backend y bloqueo fail-closed en Android.

## Incremento local P0 — 2026-12-02 (sin commit)

- Corregido el gate de UI: agregar requiere ficha `APPROVED_FOR_PUBLICATION`, evaluación completada `NO_KNOWN_INTERACTION_IN_SOURCE`, sin factores faltantes, sin error y sin interacciones detectadas.
- Una interacción detectada mantiene bloqueada la incorporación hasta disponer de resolución clínica explícita; todavía no existe flujo de override.
- El ViewModel descarta respuestas asíncronas si cambió el medicamento seleccionado o el paciente evaluado; al cambiar contexto reinicia el estado de evaluación para evitar reutilización de resultados antiguos.
- Añadidas pruebas unitarias para el gate: ficha sin aprobación, evaluación ausente/en curso/fallida, factores faltantes, interacción detectada y respuesta internamente contradictoria.
- `git diff --check`: PASS.
- Gradle `:app:testDebugUnitTest`: no ejecutado. Con variables Supabase ficticias y omitiendo Google Services, Gradle se detuvo porque no hay Android SDK ni `ANDROID_HOME`/`sdk.dir` configurados.
- No hubo migraciones, escrituras Supabase, despliegues, commits ni cambios de versión. Android permanece en `versionCode 57`, `versionName 1.2.47`.
- La restricción de un ítem por emisión Farmalink se conserva; no se elimina para simular una receta múltiple. La evaluación debe incluir la medicación concomitante del paciente por una vía clínica separada y normalizada.

## Próxima brecha verificable

- `DoctorRepository.getPatientClinicalContext(patientId)` ya recupera anamnesis, alergias declaradas, medicación declarada, edad, género y antecedentes. El campo `medications` es texto libre: no equivale a una lista conciliada de principios activos/productos.
- Faltan datos computables de función renal/hepática, embarazo/lactancia y laboratorios pertinentes; la evaluación actual no envía ese contexto estructurado al servicio.
- Próximo desarrollo: contrato de contexto clínico tipado, normalización/confirmación de medicación concomitante y evaluación del candidato contra el régimen activo completo. No inferir identidades a partir de texto ambiguo.

- Refuerzo del gate: una respuesta `NO_KNOWN_INTERACTION_IN_SOURCE` no habilita por sí sola. Se exige `evaluationScope = FULL_PATIENT_REGIMEN`, paciente y candidato coincidentes, `patientMedicationListReconciled = true`, `sourceCoverageComplete = true`, ID del candidato incluido en `evaluatedMedicationIds` y evidencia de evaluación `APPROVED_FOR_PUBLICATION`.
- El request exige explícitamente `includePatientActiveMedicationHistory = true`; el backend todavía debe implementarlo y demostrar conciliación efectiva. Si omite los campos de alcance/cobertura, sus valores por defecto bloquean la incorporación.

- Concurrencia: se incorporó `evaluationGeneration` al estado del ViewModel. Cambio de búsqueda, selección, paciente y limpieza invalida generaciones previas; las respuestas tardías de ficha/evaluación solo actualizan si coinciden generación, paciente y medicamento. `git diff --check` volvió a pasar.
- Reauditoría Gemini del parche: el prompt quedó guardado en el escritorio como `GEMINI_REAUDIT_CLINICAL_GATE_2026-12-02.md`, pero la nueva ventana de Gemini quedó sin autenticación. No se envió ni se obtuvo una segunda respuesta de Gemini.
