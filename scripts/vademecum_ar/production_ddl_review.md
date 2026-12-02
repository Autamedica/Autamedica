# AutaMedica — especificación DDL para vademécum argentino en PRODUCCIÓN

**Estado:** propuesta técnica para revisión. No es una migración ejecutable y no fue aplicada.

## 1. Destino y límites

- Destino único: proyecto Supabase de **Producción** de AutaMedica.
- Namespace propuesto: `ar_vademecum`.
- Tablas: `ar_vademecum.ar_catalog_listings` y `ar_vademecum.ar_ingestion_runs`.
- RPC: `ar_vademecum.ar_search_vademecum`.
- No existe staging ni branch intermedio en esta arquitectura.
- No se accede ni se escribe en `public.medications_br`, `public.search_medications_br` ni en objetos de Brasil.
- No se habilita escritura remota, conexión, DDL ni migraciones en esta etapa local.

Antes de aprobar DDL debe verificarse en el proyecto productivo: disponibilidad del nombre de schema, grants/roles existentes, configuración PostgREST, extensiones habilitadas y políticas vigentes. No asumir que esos objetos existen.

## 2. Modelo de datos

### `ar_catalog_listings`

Una fila representa un registro PAMI de un dataset y una vigencia concretos. Entidades y Afiliados permanecen separados.

| Campo                                                               | Tipo conceptual  | Regla                                                                               |
| ------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------- |
| dataset_key                                                         | text             | `entidades` o `afiliados`                                                           |
| data_role                                                           | text             | `precios_y_listado_entidades_ar` o `cobertura_y_copago_afiliados_ar`, según dataset |
| source_id                                                           | text             | `pami_entidades_ckan` o `pami_afiliados_ckan`, según dataset                        |
| territory_scope                                                     | text             | CHECK = `AR`                                                                        |
| effective_date                                                      | date             | Vigencia del recurso; nunca sustituir por fecha de carga                            |
| package_id / resource_id                                            | text             | Identidad CKAN de origen                                                            |
| source_record_id                                                    | text             | Identificador determinista del registro de origen                                   |
| identity_key / identity_strategy                                    | text             | Identidad P5; sin fuzzy matching ni equivalencias                                   |
| idempotency_key                                                     | text             | Única por dataset + vigencia + recurso + identidad                                  |
| record_status                                                       | text             | `active`, `superseded` o `quarantined`                                              |
| license_id / attribution                                            | text             | Obligatorios; preservar licencia y atribución                                       |
| external_code                                                       | text nullable    | Código de fuente, sin inferir homologación                                          |
| brand_raw / ingredient_text_raw / presentation_raw / laboratory_raw | text nullable    | Retención interna trazable; nunca exponer al cliente                                |
| \*\_normalized                                                      | text nullable    | Campos normalizados P5; no re-normalizar al ingerir                                 |
| dosage_form_normalized / route_normalized                           | text nullable    | Solo si P5 los produjo con evidencia                                                |
| price_amount                                                        | numeric nullable | Solo Entidades; sin inferir moneda                                                  |
| coverage_pct                                                        | numeric nullable | Porcentaje en rango 0–100                                                           |
| copay_amount                                                        | numeric nullable | Solo Afiliados                                                                      |
| importe_afiliado_raw                                                | text nullable    | Entidades; semántica `unverified`; no convertir a copago                            |
| importe_afiliado_semantic_status                                    | text             | `unverified` para el campo anterior                                                 |
| anmat_registration_status                                           | text             | `unknown` hasta consulta documental individual                                      |
| raw_row_hash                                                        | text             | SHA-256 interno para auditoría; no exponer                                          |
| batch_id                                                            | text             | Referencia al lote de ingesta                                                       |

Restricciones de integridad:

- `entidades` requiere `data_role=precios_y_listado_entidades_ar`, `source_id=pami_entidades_ckan`, precio y copago NULL.
- `afiliados` requiere `data_role=cobertura_y_copago_afiliados_ar`, `source_id=pami_afiliados_ckan`, copago y precio NULL.
- `coverage_pct` entre 0 y 100; precio/copago no negativos.
- `territory_scope='AR'` obligatorio.
- `idempotency_key` UNIQUE; además, impedir duplicación por dataset, vigencia, recurso e identidad.
- No combinar precios, coberturas, copagos o vigencias entre los dos datasets.
- `importe_afiliado_raw` no es copago ni precio validado. Su interpretación queda fuera del alcance.

### `ar_ingestion_runs`

Registro inmutable de auditoría por lote: `batch_id`, dataset, data_role, source_id, vigencia, package/resource, license/attribution, hash de catálogo y contadores de input, aceptados, insertados, actualizados, unchanged, rechazados, cuarentena y filas vacías. Incluir `reconciled` y timestamps de inicio/fin. Un lote inválido debe abortar atómicamente y quedar auditado; no puede producir una persistencia parcial silenciosa.

## 3. Índices y paginación

Índices iniciales a validar con planes reales:

- UNIQUE sobre `idempotency_key`.
- B-tree de `(dataset_key, record_status, effective_date, source_id)`.
- B-tree de `(dataset_key, effective_date, identity_key, source_record_id)`.
- Índice de `external_code` si el plan de consulta confirma su uso.

No crear índices GIN/trigram ni extensiones por anticipado. Medir con `EXPLAIN (ANALYZE, BUFFERS)` y volumen representativo antes de agregarlos.

La RPC debe usar keyset/cursor estable, nunca OFFSET. Orden total: ranking P3 y desempate por dataset, vigencia, identity_key, source_record_id e idempotency_key. El cursor es opaco, versionado, firmado con HMAC-SHA256 y vinculado a query + filtros + page_size. Límite server-side: default 20, máximo 100. El motor no expande sinónimos ni recomienda sustituciones clínicas.

El secreto HMAC debe inyectarse en runtime desde un mecanismo de secretos aprobado, con al menos 32 bytes aleatorios. Nunca incluirlo en Git, código, logs ni respuestas. Confirmar si `pgcrypto` está disponible en Producción; si no lo está, resolver la firma/verificación en el backend autorizado antes de habilitar la RPC. No crear extensiones automáticamente.

## 4. Seguridad y permisos

Roles dedicados propuestos, sujetos a conciliación con los roles ya existentes:

- `ar_vademecum_ingestor`: NOLOGIN; permisos mínimos de INSERT/UPDATE solo en las dos tablas AR.
- `ar_vademecum_rpc_owner`: NOLOGIN, sin BYPASSRLS y distinto del owner físico de tablas; SELECT mínimo requerido para la RPC.
- `authenticated`: USAGE del schema y EXECUTE únicamente sobre la RPC autorizada. Sin SELECT directo de tablas.
- `anon` y `PUBLIC`: sin USAGE/EXECUTE/SELECT/INSERT/UPDATE.

RLS habilitado y FORCE RLS en ambas tablas. Policies limitadas a `territory_scope='AR'`, dataset/data_role/source_id compatibles y roles dedicados. Revocar grants heredados y revisar grants efectivos, ownership, SECURITY DEFINER y rutas indirectas. La RPC debe:

- Tener owner dedicado y `SECURITY DEFINER`.
- Fijar `search_path = pg_catalog, ar_vademecum, pg_temp`; calificar explícitamente los objetos.
- Validar todos los argumentos, cursor, dataset, filtros y tamaño de página.
- Devolver una lista positiva de campos públicos sin raw, hashes, claves idempotentes ni provenance interna.
- No confiar en valores de territorio/dataset enviados libremente por el cliente.

No incluir `service_role` como reader ni usarlo para eludir RLS. La exposición de schema en PostgREST, si se requiere para invocar la RPC, debe ser explícita y acompañarse de revocación de acceso directo a tablas.

## 5. Aplicación atómica e idempotencia

La clave idempotente usa dataset + effective_date + resource_id + identity_key (raw_row_hash como fallback solo si falta identidad). El raw_row_hash integra el fingerprint de estado: mismo idempotency key y contenido igual = unchanged; misma clave y contenido modificado = update. Las vigencias distintas son versiones separadas, no una sustitución automática.

La ingesta consume exclusivamente `PamiListingRecord` de P5. No descarga CKAN, no consulta HTTP, no re-normaliza ni convierte moneda. PAMI es la única fuente masiva habilitada; Remedi.ar queda como fixture, ANMAT como consulta individual y SNOMED deshabilitado hasta licencia.

## 6. Criterios previos a cualquier despliegue

1. Verificar schema/roles/grants reales de Supabase Producción y ausencia de conflictos.
2. Revisar y aprobar DDL en una transacción planificada, con rollback y respaldo.
3. Probar RLS/grants con roles efectivos (anon, authenticated, ingest y owner de RPC); no basta una inspección estática.
4. Probar RPC y cursores firmados con datos sintéticos antes de cargar registros reales.
5. Ejecutar reconciliación de lotes, pruebas de no mezcla de datasets y medición de planes.
6. Solo después autorizar explícitamente la aplicación en Producción y verificar el resultado remoto.

**Este documento no crea tablas, roles, políticas, extensiones ni funciones.** La conexión y ejecución remota quedan pendientes de una etapa productiva autorizada.

### Compatibilidad de roles P4 → P3

El adaptador P6 acepta exclusivamente estos roles de entrada estructurales de P4:

- `listado_entidades_raw` para Entidades.
- `listado_afiliados_raw` para Afiliados.

Al preparar la fila productiva, los canoniza respectivamente a `precios_y_listado_entidades_ar` y `cobertura_y_copago_afiliados_ar`, alineados con el registro semántico de fuentes P3. El rol de entrada P5 se conserva en la provenance interna de ingestión; no se expone al cliente.
