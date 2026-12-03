# Propuesta lógica — dominio clínico de medicamentos AR

Documento de diseño; no es migración SQL y no se ejecuta en producción.

Separar el catálogo PAMI (ar_catalog_listings) de farmacología clínica.

- ar_clinical_ingredients: identidad canónica, sal, combinación, sinónimos y estado.
- ar_clinical_monographs: ingrediente, versión, población, mecanismo, indicaciones, contraindicaciones, precauciones, reacciones adversas, embarazo/lactancia y revisión.
- ar_clinical_posology: ingrediente, indicación, población, formulación, dosis/unidad, vía, frecuencia, duración, ajuste renal/hepático, nota y evidencia.
- ar_clinical_interactions: pares de ingredientes o clases, mecanismo, riesgo, acción, alcance PAIR/CLASS, evidencia y revisión.
- ar_clinical_evidence: fuente/edición, capítulo, página física PDF, tipo de evidencia, paráfrasis, estado y revisor; relación a nivel de afirmación.
- ar_clinical_product_links: vínculo validado con catálogo AR según ingrediente, sal, concentración, forma, liberación y vía; nunca solo por parecido de nombre.

Estados: EXTRACTED, NORMALIZED, REVIEW_REQUIRED, REVIEWED_BY_CLINICIAN, APPROVED_FOR_PUBLICATION, REJECTED, SUPERSEDED, NOT_EVALUATED.

Seguridad: RPC/servicio allowlist, roles/RLS mínimos, no mostrar notas internas; no declarar safe/no interaction por ausencia; no reutilizar clinical_rules (es reglas operativas y auditoría, no monografías); no incorporar medicamentos BR.
