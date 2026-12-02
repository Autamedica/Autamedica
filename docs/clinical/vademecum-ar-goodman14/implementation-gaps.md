# Estado técnico del vademécum clínico — AutaMedica

## Implementado en esta sesión

- Extracción local del Goodman 14e en dos lotes JSON.
- 22 perfiles preliminares, 25 interacciones y 85 evidencias.
- Evidencia con capítulo, página física del PDF, tipo, campo objetivo y alcance (clase o ingrediente).
- Catálogo de 29 endpoints externos/clases/nutrientes para evitar monografías ficticias.
- Propuesta lógica de tablas y validadores locales.

## No implementado / no acreditado

- No hay evidencia de que la Edge Function `ar-vademecum-clinical` exista o esté desplegada en Supabase.
- No hay tablas clínicas pobladas en producción ni migraciones creadas por este trabajo.
- No se verificó que Android consuma un backend operativo.
- No está implementado un motor completo de evaluación de interacciones para toda la receta.
- El contexto del paciente (alergias, embarazo, edad, función renal/hepática y medicación concomitante) no está acreditado como conectado a un motor de reglas completo.
- El DTO `ClinicalDrugSheet` aún no representa todos los campos del modelo extraído: mecanismo, reacciones adversas, embarazo/lactancia estructurados y riesgos específicos necesitan ampliación.
- **Defecto P0 identificado y corregido localmente:** `ClinicalVademecumSection.kt` ya no usa `enabled = true`. `canAddClinicalMedication` exige ficha `APPROVED_FOR_PUBLICATION`, evaluación `FULL_PATIENT_REGIMEN` asociada al paciente/candidato actual, lista habitual conciliada, cobertura de fuentes completa, evidencia aprobada y ausencia de factores faltantes/interacciones detectadas. La respuesta candidata aislada queda bloqueada. Falta backend que emita ese contrato y falta ejecutar pruebas por ausencia de Android SDK.
- No se considera acreditada la validación clínica del contenido ni la integración real del gate en una emisión asistencial: el gate existe solo en el worktree local, todavía sin backend ni compilación/pruebas ejecutadas.
- No se ejecutó una compilación Android exitosa ni prueba E2E de este flujo.

## Condición de avance

Antes de exponerlo como ficha definitiva: revisión por farmacólogo/a y médico/a responsable, conciliación con prospectos argentinos vigentes, confirmación de identidad/presentación y desarrollo backend con RLS, auditoría, pruebas y bloqueo fail-closed cuando la evaluación falte o falle. No conectar el botón de prescripción a datos clínicos no aprobados.

## Corrección local posterior a auditoría Gemini — 2026-12-02

- **Corregido en el worktree, no integrado:** el botón de incorporación ya no usa `enabled = true`. La condición central está en `ClinicalVademecum.kt::canAddClinicalMedication`.
- La incorporación exige ficha aprobada para publicación, evaluación de fuente completada, cero factores del paciente pendientes y ausencia de hallazgos de interacción detectados. Mientras no exista resolución clínica/override, una interacción detectada bloquea.
- `ClinicalVademecumViewModel` ahora invalida la evaluación al cambiar paciente/medicamento y descarta respuestas tardías pertenecientes a otro contexto.
- Se agregaron pruebas unitarias de estados permitidos y bloqueados. No se pudo ejecutar Gradle: el equipo no tiene Android SDK configurado; con valores de entorno de prueba Gradle falla en la detección de SDK. `git diff --check` sí pasó.
- No se tocó producción, SQL, Supabase, Edge Functions, Farmalink, Memed ni versiones Android.
- **Límite de Farmalink:** se conserva la emisión actual de un solo ítem. El motor deberá evaluar el candidato frente al tratamiento concomitante activo del paciente; no debe romperse el contrato de emisión para conseguir interacciones multi-fármaco.

## Brecha de contexto del paciente

- Existe `DoctorRepository.getPatientClinicalContext(patientId)`, que obtiene anamnesis y devuelve alergias, medicación declarada, edad, género y antecedentes.
- `PatientClinicalContext.medications` es un campo de texto libre. No se puede usar como lista confiable de ingredientes ni resolver sales, concentraciones o formulaciones sin normalización y confirmación.
- Aún faltan campos estructurados y actualizados para eGFR/creatinina, función hepática, embarazo/lactancia y laboratorios relevantes. El ViewModel clínico actual tampoco transmite ese contexto al evaluador.
- Siguiente paso: definir DTO clínico tipado y estados de dato ausente/no confirmado; resolver medicamentos concomitantes a identidades canónicas y evaluar el régimen completo. No convertir automáticamente texto libre en hechos clínicos.

- **Carreras de estado:** se añadió generación de evaluación para invalidar respuestas tardías incluso cuando el médico vuelve a seleccionar el mismo medicamento. La carga de ficha y la evaluación comprueban generación, paciente y candidato antes de cambiar el estado.
- La reauditoría independiente de Gemini para este parche quedó preparada localmente, no ejecutada: la ventana nueva de Gemini no tenía sesión autenticada.
