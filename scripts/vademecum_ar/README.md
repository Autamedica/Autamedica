# Vademecum Argentino - Adaptador Efimero PAMI, Normalizacion y Calidad (Prompt 4 & 5)

Modulo acotado dentro de `scripts/vademecum_ar/` con separacion estricta de etapas:

- `config.py`, `ckan_client.py`, `validator.py`, `fetcher.py`, `manifest.py`, `cli.py`: ingestion estructural efimera en `dry-run` sobre HTTPS (`datos.pami.org.ar`), validacion `CC-BY-4.0`, vigencia, firma/MIME/hash/limites, limpieza verificada en `finally` y reporte estructural sin invocar normalizacion semantica ni `matching`.
- `normalizer.py` y `quality.py`: etapa independiente de normalizacion conservadora y control de calidad (`run_prompt5_normalization_pipeline`), preservando `IMPORTE AFILIADO` en `entidades` como dato `raw` con `semantic_status="unverified"` (sin mapearlo a `copay_amount`), `COPAGO` en `afiliados`, `price_amount = None` en `afiliados`, ceros observados separados de anomalias estadisticas no calculadas y serializacion `Decimal` exacta.
- `tests/test_vademecum_ar_prompt3.py`, `tests/test_vademecum_ar_prompt4.py`, `tests/test_vademecum_ar_prompt5.py`: pruebas unitarias sinteticas sin red externa.

## Prompt 6 — contrato local preparado para Supabase de PRODUCCIÓN

- Destino de arquitectura: proyecto Supabase de Producción, schema dedicado `ar_vademecum`; **no existe staging** en el diseño.
- `production_contract.py`: validación de registros P5, aislamiento AR, roles/data_role reales del registro de fuentes, source_id por dataset, idempotencia, lotes atómicos en memoria y contrato RLS/grants.
- `cursor.py`: cursores opacos v1 con HMAC-SHA256, clave de al menos 32 bytes inyectada en runtime, binding a query/filtros/page size y validación estricta.
- `search_engine.py`: ranking P3, filtros por dataset/fuente/vigencia/estado, keyset sin OFFSET, desempate estable y salida por lista positiva de campos públicos. Mantiene solo `page_size + 1` candidatos en memoria.
- `tests/test_vademecum_ar_prompt6.py`: tests offline de idempotencia, actualización, separación de Entidades/Afiliados, cursor, paginación, seguridad de salida y dataset sintético de 12.000 registros.
- `production_ddl_review.md`: propuesta de schema, tablas, RPC, índices, RLS y privilegios. Documento de revisión; **no es una migración ejecutable**.

No se conecta Supabase remoto ni se ejecutan DDL, migraciones o escrituras productivas desde esta etapa. La prueba local verifica contratos y comportamiento en memoria; no acredita que el schema, roles, RLS o RPC existan en Producción. La aplicación remota exige conciliación de los objetos reales, revisión de permisos efectivos y autorización separada.

La entrada P6 acepta los data_role estructurales de P4 (listado_entidades_raw / listado_afiliados_raw) y los canoniza al rol semántico de P3 al preparar la fila de Producción; conserva el valor P5 original en provenance interna.

## Cobertura medible de marcas argentinas y desempate genérico/alfabético (Ref #1125)

### Medición reproducible por dataset y vigencia (`effective_date`)

- `catalog_model.py` (`BrandCoverageReport`, `measure_brand_coverage`, `measure_brand_coverage_by_dataset_and_date`, `measure_expected_brand_gaps`) y `quality.py` (`build_brand_coverage_report_from_listings`) calculan métricas reproducibles aisladas por `dataset_key` (`entidades` o `afiliados`) y `effective_date`:
  - **Denominador:** `accepted_records_denominator` (registros aceptados del corte evaluado, reconciliado con `quarantined_records` y `empty_rows` cuando se pasa `QualityAuditSummary`).
  - **Numeradores y porcentajes no vacíos (`Decimal` a 2 decimales):** marca comercial (`non_empty_brand_*`), principio activo (`non_empty_ingredient_*`), presentación (`non_empty_presentation_*`) y registros completos en los tres campos (`complete_core_fields_*`).
  - **Distintos:** marcas distintas (`distinct_brands_count`), principios activos distintos (`distinct_ingredients_count`), presentaciones distintas (`distinct_presentations_count`) y combinaciones `(marca, principio, presentación)` distintas.
  - **Procedencia y reproducibilidad:** `source_id`, `source_name`, `effective_date`, `licenses`, `attributions` y `catalog_digest_sha256`.
  - **Declaración honesta de no totalidad literal:** `claims_literal_national_totality = False` y `honest_coverage_statement` desde `sources_registry.py`. Las métricas reflejan únicamente registros aceptados del dataset abierto PAMI CKAN vigente en la fecha indicada; **no acreditan totalidad literal** de las marcas comerciales argentinas, ANMAT VNM ni catálogos propietarios (Farmalink/AlfaBeta).

### Proceso de actualización y alta de faltantes

1. Obtener la nueva vigencia oficial habilitada (`entidades` CSV o `afiliados` XLSX en `datos.pami.org.ar`, o fuente oficialmente licenciada/acreditada para Anexo 2), validando licencia `CC-BY-4.0` (o licencia aplicable) y `effective_date`.
2. Ejecutar `run_prompt5_normalization_pipeline(...)` en `quality.py` para normalizar conservadoramente, aislar filas inválidas en cuarentena y verificar reconciliación exacta (`total_rows_read == accepted + quarantined + empty`).
3. Generar el reporte de cobertura con `build_brand_coverage_report_from_listings(...)` y, cuando exista una lista de control offline de marcas/drogas esperadas, evaluar faltantes con `measure_expected_brand_gaps(...)`.
4. Para **alta de faltantes** (`MISSING_BRAND_INTAKE_POLICY` en `sources_registry.py`), nunca fabricar marcas no verificadas manualmente: cada alta debe ingresar por fuente autorizada y trazable (`source_id`, `effective_date`, `license_id`, `active_ingredient`, `brand_name`, `presentation`, `laboratory_name`) y volver a medirse con nuevo denominador y `catalog_digest_sha256`.

### Búsqueda parcial alfabética, genérico primero y desempate alfabético

- `normalizer.py` define `strip_accents_uppercase`, `is_generic_listing` y `build_alphabetical_search_sort_key` como única fuente compartida.
- `catalog_search.py` y `search_engine.py` preservan intactos los puntajes del ranking P3 (`exact_code=1.0 > exact_field=0.95 > prefix=0.85 > substring=0.75 > typo_tolerant`) y soportan búsqueda parcial literal (prefijos/subcadenas) sin acentos por marca y principio activo.
- A **igual puntaje**, ambos motores ordenan primero las denominaciones genéricas (`is_generic=True`, ej. marca igual al principio activo, principio + concentración, principio + laboratorio o marcador explícito `GENERICO`/`SIN MARCA`) y desempatan alfabéticamente (`A-Z`) antes de los desempates técnicos de trazabilidad. En `search_engine.py` esto se codifica dentro de la clave keyset de 6 componentes sin alterar `cursor.py` ni contratos de producción.

### Pruebas offline

```bash
python3 -m unittest discover -s scripts/vademecum_ar/tests -p "test_*.py"
```

Alcance estrictamente local en `scripts/vademecum_ar/`: no modifica backend, RLS, migraciones, producción, pagos, UI ni secretos.
