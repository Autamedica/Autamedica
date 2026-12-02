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

La entrada P6 acepta los data_role estructurales de P4 (listado_entidades_raw / listado_afiliados_raw) y los canoniza al rol semÃ¡ntico de P3 al preparar la fila de ProducciÃ³n; conserva el valor P5 original en provenance interna.
