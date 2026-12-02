# Piloto vademécum clínico AR — Goodman 14.ª edición

**Estado:** borrador local; no validado por dirección médica, no publicado y no cargado en Supabase.

## Inventario acumulado

- 22 perfiles de principios activos o combinaciones.
- 25 relaciones de interacción/precaución.
- 85 referencias de evidencia con capítulo, página física del PDF, tipo, campo objetivo y alcance.
- 29 entidades externas/clases/nutrientes tipados para completar endpoints de interacciones.
- 0 perfiles revisados/aprobados por médico o farmacólogo.

## Fuente y límites

Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14.ª edición, McGraw Hill, ©2023. Las páginas son físicas del PDF, desde 1; no necesariamente coinciden con la paginación impresa.

El material es una extracción de estudio en redacción original, no una transcripción ni sustituto de prospectos argentinos. Goodman no acredita registro ANMAT, vigencia de prospecto local, disponibilidad comercial ni aprobación clínica. No se copian capítulos ni tablas completas. Revisar derechos antes de cualquier redistribución comercial.

## Archivos principales

- pilot-master-draft.json: ensamblado de los dos lotes.
- pilot-master-manifest.json: conteos y estado.
- interaction-entity-catalog.json: clases y principios activos mencionados en interacciones, sin monografía en este piloto.
- INDEX.md: inventario y alcance.
- clinical-data-draft.json / evidence-ledger.json: lote 1.
- batch-02-clinical-data.json / batch-02-evidence-ledger.json: lote 2.
- schema-proposal.md: esquema lógico, no migración.
- validation-rules.md: reglas de calidad y seguridad.
- validate_goodman_batch.py / validate_all_batches.py / validate_master.py: validadores locales.
- implementation-gaps.md: brechas técnicas del scaffold Android/backend.

## Criterios

EXTRACTED_REVIEW_REQUIRED no equivale a validación médica. NOT_EVALUATED no equivale a ausencia de riesgo. Las dosis solo conservan el contexto de indicación, población y formulación citado. Metoprolol succinato ER no es intercambiable por inferencia con tartrato IR. Warfarina no es prescribible automáticamente desde este dataset. El apéndice II de interacciones es selectivo y no exhaustivo.

## Pendientes

Validación farmacológica/médica; conciliación con ANMAT y prospectos argentinos; confirmación de presentaciones; completar dosis, reacciones adversas, embarazo/lactancia, ajustes renal/hepático, pediatría; diseño y pruebas de backend, RLS y auditoría. Sin producción hasta autorización.
