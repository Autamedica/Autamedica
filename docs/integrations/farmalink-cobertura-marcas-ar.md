# Farmalink Anexo 2 — Medición de cobertura de marcas argentinas y búsqueda marca/principio

**Issue de referencia:** `#1125` — *Farmalink Anexo 2: cobertura de marcas argentinas medible*
**Fecha de medición:** `2026-12-22`
**Commit base auditado (`origin/main`):** `e663bcf6`
**Estado global:** **BRECHA ABIERTA — NO ACREDITA TOTALIDAD LITERAL DE MARCAS COMERCIALIZADAS EN ARGENTINA**
**Alcance territorial:** Exclusivamente flujos de Argentina (`RecetaElectRest` v3.0.0). Sin credenciales de producción, sin lecturas/escrituras remotas y sin datos de pacientes ni secretos.

---

## 1. Objeto de auditoría (Anexo 2)

El Anexo 2 de Farmalink exige:

1. Cobertura de marcas comerciales comercializadas en Argentina (`brand_name` / denominación comercial y presentación).
2. Búsqueda por marca comercial y por principio activo (incluyendo búsqueda parcial, prioridad de denominación genérica y orden alfabético, alineado con la Ley 25.649).

La capacidad técnica de persistir `brand_name` (en base de datos) y `commercial_name` / `generico=N` (en emisión y PDF) existe en el código, pero la cobertura argentina real no estaba medida ni contrastada contra un denominador reproducible. Este documento mide los datos versionados en el repositorio, documenta fuentes, fechas de actualización y proceso de alta de faltantes, verifica el algoritmo de búsqueda en código y deja una declaración honesta de cobertura junto con los casos QA documentados.

---

## 2. Medición en el repositorio y datos versionados (denominadores y porcentajes)

Medición efectuada por inspección directa de los archivos versionados en `origin/main` (`e663bcf6`):

| Fuente / artefacto versionado en el repo | Denominador medido | Principios activos con marca AR | Marcas distintas medidas | Presentaciones AR con registro / `codProducto` | Porcentaje medido | Estado y observaciones |
| --- | --- | --- | --- | --- | --- | --- |
| **Tabla regulatoria `public.vademecum_presentations`** (`supabase/migrations/20261209080000_create_and_seed_vademecum_presentations_br_batch1.sql` + `supabase/seed_clinical_vademecum.sql`) | `171` presentaciones (`45` principios activos, `47` `brand_name`) | `0 / 45` (`0 / 297` publicados) | `0` marcas AR (`47` marcas BR) | `0 / 171` | **`0.00%` AR** (`100.00%` BR) | Las `171` filas pertenecen a `country = 'BR'` (ANVISA/CMED, vigencia `2026-10-09`, todas en `pending_clinical_approval`). `country = 'AR'` tiene **`0` filas**. |
| **Tabla maestra de principios activos `public.vademecum_active_ingredients`** (`supabase/migrations/20261202153500` a `20261213050000`) | `336` registros (`299` `approved_published`: `297` monografías prescribibles + `2` triggers de interacción; `37` `pending_clinical_approval`) | `0 / 297` estructurados (`0` filas AR en tabla de presentaciones) | Sin columna `brand_name` | `0 / 336` | **`0.00%`** en presentaciones comerciales | Solo almacena denominación genérica (`inn_es`, `inn_en`, `dcb_pt`, `synonyms`). El buscador RPC `search_vademecum_ingredients` no consulta `vademecum_presentations`. |
| **Catálogo UI Web `WEB_DRUG_CATALOG`** (`apps/web/src/components/doctors/medical/drug-selector-fuzzy.ts`) | `28` principios activos/combinaciones (`DrugCatalogOption`) | `28 / 28` del subconjunto UI; **`28 / 297` del maestro publicado** | `50` marcas distintas | `0 / 28` presentaciones regulatorias (`0` `codProducto` / `codDroga` / ANMAT) | **`100.00%`** interno UI / **`9.43%`** vs. `297` principios publicados (**`8.33%`** vs. `336` totales) | Subconjunto curado manualmente con `1` `defaultDosage` orientativo por droga; mezcla marcas habituales en AR (*Amoxidal*, *Tafirol*, *Actron*, *Lotrial*, *Losacor*, *Rivotril*, *Ulcozol*, etc.) con marcas de referencia globales (*Tylenol*, *Augmentin*, *Zoloft*, *Losec*, etc.). |
| **Catálogo UI Android fallback `COMMON_MEDICATIONS` y `COMMON_DRUG_STEMS`** (`apps/android/.../ClinicalCatalogs.kt` y `DrugSelectorUiHelpers.kt`) | `30` ítems genérico+dosis (`22` principios activos distintos) / `47` stems genéricos | `0 / 30` ítems (`0 / 22` principios) / `0 / 47` stems | `0` marcas comerciales | `0 / 30` | **`0.00%`** | Solo nombres genéricos; en modo AR `CreatePrescriptionScreen.kt` delega en `ar-vademecum-clinical` → `search_vademecum_ingredients` (sin catálogo de marcas AR). |
| **Pipeline offline AR `scripts/vademecum_ar/`** (`sources_registry.py`, `catalog_model.py`, `quality.py`) | `0` registros AR versionados en Git | `0` | `0` | `0` | **`0.00%` versionado** | Infraestructura de ingestión efímera desde `datos.pami.org.ar` y medición reproducible (`BrandCoverageReport`) lista; no hay cortes CSV/XLSX reales commiteados en el repo (solo fixtures sintéticos de test). |
| **Borrador clínico local** (`docs/clinical/vademecum-ar-goodman14/pilot-master-manifest.json`) | `22` principios activos | `0 / 22` | `0` | `0 / 22` | **`0.00%`** | Marcado explícitamente `LOCAL_DRAFT_NOT_CLINICALLY_VALIDATED`. |
| **Tabla Brasil legado `public.medications_br`** (`supabase/migrations/20260925230000_create_medications_br_cmed.sql`) | Exclusiva `BR` (CMED) | `0` AR | `0` AR | `0` AR | **`0.00%` AR** | No aplicable a jurisdicción Argentina. |

### Regla de emisión Farmalink observada en código

- Desde PR `#1406` (`29140e91`), `apps/web/src/lib/prescriptions/issue-prescription.service.ts` mantiene `FARMALINK_AR_PRESENTATIONS` vacío (`[]`), eliminó los códigos globales por defecto en runtime (no lee `FARMALINK_DEFAULT_PRODUCT_CODE` ni `FARMALINK_DEFAULT_DRUG_CODE`) y falla cerrado devolviendo `farmalink_codes_missing` antes de reservar o contactar al proveedor cuando un ítem no tiene un par válido y verificable (`codProducto` y `codDroga`). Para datos anteriores sin referencia de catálogo (`catalog_item_id` / `catalog_version`), únicamente se aceptan pares explícitos ya presentes en el ítem.
- Cuando se selecciona modalidad con marca recomendada (`generico=N`), `issue-prescription.service.ts` falla de forma cerrada (`FarmalinkMappingError('items.0.commercialName')`) si falta `commercial_name`, y `pdf-prescription.service.ts` rechaza emitir PDF de homologación en modo `N` sin `commercialName` (`farmalink_brand_pdf_requires_commercial_name`).

---

## 3. Declaración honesta de cobertura

> **Declaración verificable al `2026-12-22` (commit `e663bcf6`):**
>
> 1. **En base de datos versionada (`public.vademecum_presentations`, `country = 'AR'`):** la cobertura medida de marcas y presentaciones comerciales argentinas es **`0 / 171` filas (`0.00%`)** y **`0 / 297` principios activos prescribibles publicados (`0.00%`)** (`0 / 336` sobre el total de ingredientes versionados).
> 2. **En selector clínico Web (`WEB_DRUG_CATALOG`):** existen **`50` marcas comerciales distintas** mapeadas sobre **`28` principios activos (`28 / 28 = 100.00%` del catálogo UI web)**, lo que equivale al **`9.43%` (`28 / 297`)** de los principios activos prescribibles publicados en base de datos (`8.33%`, `28 / 336`, sobre el total de ingredientes versionados) y **`0.00%` (`0 / 28`)** de presentaciones comerciales con registro ANMAT o código de producto (`codProducto` / `codDroga`) versionado.
> 3. **En selector fallback Android (`COMMON_MEDICATIONS` / `COMMON_DRUG_STEMS`):** la cobertura de marcas comerciales es **`0 / 30` (`0.00%`)** y **`0 / 47` (`0.00%`)**.
> 4. **No totalidad literal:** AutaMedica **NO declara ni acredita totalidad literal** de las marcas comercializadas en la República Argentina ni equivalencia con el universo completo de ANMAT VNM o catálogos comerciales de farmacia. Toda afirmación externa debe reportar exclusivamente los denominadores, porcentajes y alcance medidos aquí.

---

## 4. Fuentes, fechas de actualización y proceso de alta de faltantes

### 4.1 Inventario de fuentes y fechas

| Fuente | Tipo y licencia | Fecha / cadencia de actualización | Estado en repo al `2026-12-22` | Alcance real |
| --- | --- | --- | --- | --- |
| **`WEB_DRUG_CATALOG`** (`apps/web/src/components/doctors/medical/drug-selector-fuzzy.ts`) | Curación manual interna | Sin `effective_date` por lote ni cadencia formal | Versionado en código (`28` principios / `50` marcas) | Autocompletado ambulatorio UI Web; no acredita registro ANMAT ni códigos `codProducto`. |
| **`medicamentos.api.br` (ANVISA/CMED)** | API pública Brasil | Vigencia `2026-10-09` | Versionado (`171` filas `BR` en `pending_clinical_approval`) | Solo Brasil; `0` aporte a Argentina. |
| **PAMI — Medicamentos para Entidades (`pami_entidades_ckan`)** (`https://datos.pami.org.ar/dataset/medicamentos-para-entidades`) | Datos abiertos AR (`CC BY 4.0`) | Mensual / dinámica por recurso CKAN (`effective_date` explícita) | Adaptador implementado en `scripts/vademecum_ar/`; **`0` filas versionadas** | Aporta `ALFABETA`, `PRINCIPIO ACTIVO`, `MARCA COMERCIAL`, `PRESENTACION`, `LABORATORIO`, `PVP_PAMI`, `COBERTURA`; no acredita exhaustividad nacional ni aprobación ANMAT. |
| **PAMI — Medicamentos para Afiliados (`pami_afiliados_ckan`)** (`https://datos.pami.org.ar/dataset/medicamentos-para-afiliados`) | Datos abiertos AR (`CC BY 4.0`) | Bimestral / dinámica por recurso CKAN (`effective_date` explícita) | Adaptador implementado en `scripts/vademecum_ar/`; **`0` filas versionadas** | Aporta `DROGA`, `MARCA`, `PRESENTACION`, `LABORATORIO`, `COBERTURA`, `COPAGO`; separado estrictamente de `entidades`. |
| **ANMAT / VNM y RCP** (`https://www.anmat.gob.ar/Medicamentos/basedat.asp`) | Referencia regulatoria oficial AR | Según publicación oficial ANMAT | Solo referencia documental (`status = "reference_only"`) | Consulta puntual oficial; sin descarga masiva habilitada ni scraping. |
| **Catálogo maestro de productos del proveedor (`codProducto` / `codDroga`)** | Catálogo contractual de homologación | Sujeto a entrega/actualización del proveedor | Pendiente de recepción e ingesta versionada | Requerido para resolver `codProducto` y `codDroga` reales por presentación en `generico=S` y `generico=N`. |

### 4.2 Proceso controlado de alta de faltantes

Definido en `MISSING_BRAND_INTAKE_POLICY` (`ar_missing_brand_controlled_intake_v1` en `scripts/vademecum_ar/sources_registry.py`), con prohibición absoluta de inventar marcas o códigos sin fuente trazable:

1. **Detección del faltante:** ejecutar conciliación offline (`measure_expected_brand_gaps` sobre una lista de control o reporte de búsquedas sin resultado en UI / emisión) registrando término buscado, principio activo esperado y jurisdicción `AR`.
2. **Validación de fuente autorizada y vigencia:** verificar el producto comercial en una vigencia más reciente de PAMI CKAN (`CC BY 4.0`), en consulta oficial ANMAT VNM o en el maestro autorizado del proveedor con `codProducto` y `codDroga`. Registrar obligatoriamente los 7 campos de procedencia: `source_id`, `effective_date`, `license_id`, `active_ingredient`, `brand_name`, `presentation`, `laboratory_name`.
3. **Normalización conservadora y cuarentena:** ejecutar el pipeline de normalización (`run_prompt5_normalization_pipeline`) preservando `raw` y enviando a cuarentena cualquier fila con atributos incompletos (`allows_unverified_manual_brand_fabrication = False`), verificando reconciliación exacta (`total_rows_read == accepted + quarantined + empty`).
4. **Gobernanza clínica en base de datos (cuando se cargue `country = 'AR'` en `vademecum_presentations`):** toda alta debe ingresar en `pending_clinical_approval` y requerir aprobación clínica explícita antes de publicarse (`approved_published`).
5. **Re-medición reproducible:** regenerar `BrandCoverageReport` (`measure_brand_coverage`) actualizando denominador de aceptados, numeradores, porcentajes a 2 decimales y `catalog_digest_sha256`.

---

## 5. Verificación en código de búsqueda parcial alfabética con genérico primero

Se inspeccionaron los cuatro caminos de búsqueda presentes en el repositorio:

### 5.1 Selector Web (`apps/web/src/components/doctors/medical/drug-selector-fuzzy.ts`) — **VERIFICADO (sobre `28` drogas / `50` marcas)**

- **Normalización y parcialidad:** `normalizeDrugText` aplica normalización Unicode `NFD`, elimina diacríticos, convierte a minúsculas y colapsa espacios. `searchDrugMatches` exige `query.length >= 2` y puntúa en `scoreSingleLabel`: exacto (`0`), prefijo completo (`1`), prefijo de token (`2`), subcadena (`3`) y Damerau-Levenshtein (`10 + dist` para `length >= 3`).
- **Genérico primero:** asigna `tier = 0` cuando el principio activo (`name` o `altNames`) tiene coincidencia directa (`score <= 3`), antes que `tier = 1` (marca en `brandNames` con `score <= 3`); análogamente `tier = 2` (genérico difuso) precede a `tier = 3` (marca difusa).
- **Orden alfabético:** ordena por `a.tier - b.tier || a.score - b.score || compareAlphabetical(a.option.name, b.option.name)` usando `localeCompare(..., "es", { sensitivity: "base" })`. Si varias marcas de una misma droga empatan en puntaje, desempata alfabéticamente por marca (`compareAlphabetical(brand, bestBrandName)`).
- **Límite real:** solo cubre las `28` drogas y `50` marcas de `WEB_DRUG_CATALOG`; no consulta `vademecum_presentations` ni PAMI/ANMAT.

### 5.2 Buscador AR offline y contrato de keyset (`scripts/vademecum_ar/`) — **VERIFICADO (sin datos reales en Git)**

- `normalizer.py` provee `strip_accents_uppercase`, `is_generic_listing` y `build_alphabetical_search_sort_key` (retorna `generic_rank = 0` para denominación genérica y `1` para marca comercial, seguido de orden alfabético `A-Z` por principio activo, marca, presentación y laboratorio).
- `catalog_search.py` (`search_catalog_products`) y `search_engine.py` (`search_production_catalog_keyset`) preservan el ranking de relevancia (`exact_code=1.0 > exact_field=0.95 > prefix=0.85 > substring=0.75 > typo_tolerant`) y aplican `build_alphabetical_search_sort_key` a igual puntaje (codificado en cursor keyset HMAC-SHA256 de 6 componentes en `search_engine.py`).
- **Límite real:** `0` registros AR versionados en Git; opera sobre cortes cargados en runtime o fixtures sintéticos de prueba.

### 5.3 Buscador SQL / Edge Function AR (`search_vademecum_ingredients` y `ar-vademecum-clinical`) — **BRECHA PARCIAL**

- `supabase/migrations/20261212150000_vademecum_pk_engine_and_blockers.sql` (`search_vademecum_ingredients`) normaliza sin acentos (`_vademecum_norm`), busca coincidencias parciales (`LIKE '%...%'`, prefijo `LIKE '...%'`, trigrama `%`) sobre `id`, `atc_code`, `inn_es`, `inn_en`, `dcb_pt` y `synonyms`, y desempata alfabéticamente por `ing.inn_es ASC`.
- **Brecha verificada:** la función SQL **no consulta `public.vademecum_presentations`** (que además tiene `0` filas `'AR'`) ni distingue jerarquía genérico vs. marca comercial. Solo resolvería una marca si apareciera incidentalmente en `synonyms` (caso aislado, no sistemático).

### 5.4 Selector Android (`apps/android/.../DrugSelectorUiHelpers.kt` y `CreatePrescriptionScreen.kt`) — **BRECHA DE MARCAS**

- `filterDrugSuggestionsFuzzy` soporta búsqueda parcial sin acentos y tolerancia Damerau-Levenshtein sobre `COMMON_MEDICATIONS` (`30` ítems genéricos, `0` marcas), ordenando por puntaje → longitud → orden lexicográfico.
- En jurisdicción AR (`useSingleExternalVademecumSearch = true`), `CreatePrescriptionScreen.kt` consulta `ar-vademecum-clinical` (`search_vademecum_ingredients`), heredando la ausencia de marcas comerciales AR en BD.

---

## 6. Casos QA marca / principio activo documentados

| ID QA | Consulta de entrada | Capa evaluada | Resultado esperado y verificado | Evidencia / estado |
| --- | --- | --- | --- | --- |
| **QA-01** | `"di"` (`limit = 10`) | `WEB_DRUG_CATALOG` (`searchDrugMatches`) | 4 genéricos en orden `(tier 0, score, A-Z)`: `Diclofenaco`, `Dipirona`, `Amlodipino`, `Loratadina`; luego marca (`tier 1`): `Hidroclorotiazida` (`matchedBrand: "Diurex"`). | **Automatizado** (`drug-selector-fuzzy.test.ts`) |
| **QA-02** | `"lo"` (`limit = 10`) | `WEB_DRUG_CATALOG` (`searchDrugMatches`) | Genéricos primero (`Loratadina`, `Losartán`, y subcadenas genéricas) antes que marcas (`Enalapril` / `Lotrial`, `Omeprazol` / `Losec`, `Sertralina` / `Zoloft`). | **Automatizado** (`drug-selector-fuzzy.test.ts`) |
| **QA-03** | `"amox"` (`limit = 10`) | `WEB_DRUG_CATALOG` (`searchDrugMatches`) | Genéricos alfabéticos: `Amoxicilina`, `Amoxicilina + Ácido Clavulánico` (`matchKind: "generic"`). | **Automatizado** (`drug-selector-fuzzy.test.ts`) |
| **QA-04** | `"ce"` (`limit = 6`) | `WEB_DRUG_CATALOG` (`searchDrugMatches`) | Desempate alfabético de genéricos: `Cefalexina` antes de `Cetirizina`. | **Automatizado** (`drug-selector-fuzzy.test.ts`) |
| **QA-05** | `"optam"`, `"amoxid"`, `"tafi"`, `"actr"`, `"lotr"`, `"rivot"`, `"ulco"`, `"dioxa"`, `"ciria"` | `WEB_DRUG_CATALOG` (`searchDrugMatches`) | Resuelve marca parcial al principio activo genérico con `matchKind: "brand"` y `matchedBrand` exacto (`Optamox` / `Optamox Duo`, `Amoxidal`, `Tafirol`, `Actron`, `Lotrial`, `Rivotril`, `Ulcozol`, `Dioxaflex`, `Ciriax`). | **Automatizado** (`drug-selector-fuzzy.test.ts`) |
| **QA-06** | `"LOSARTAN"` (mayúsculas sin tilde) | `WEB_DRUG_CATALOG` (`searchDrugMatches`) | Normaliza diacríticos y resuelve `Losartán` (`matchKind: "generic"`). | **Automatizado** (`drug-selector-fuzzy.test.ts`) |
| **QA-07** | `"ibu"` / `"amox"` con mezcla de genérico + marcas (`IBUPIRAC`, `ACTIPRON`, `FABOGESIC`, `AMOXIDAL`, `TRIFAMOX`, `ABOXIL`) | `scripts/vademecum_ar/` (`search_catalog_products` y `search_production_catalog_keyset`) | A igual puntaje, ordena genéricos (`IBUPROFENO`, `IBUPROFENO 600` / `AMOXICILINA`, `AMOXICILINA FABRA`) antes de marcas comerciales ordenadas `A-Z` (`ACTIPRON`, `FABOGESIC`, `IBUPIRAC` / `ABOXIL`, `AMOXIDAL`, `TRIFAMOX`), preservado entre páginas keyset `next`/`prev`. | **Automatizado** (`test_vademecum_ar_brand_coverage_1125.py`) |
| **QA-08** | `"buscapina"`, `"alplax"` (marcas reales AR fuera de las 28 drogas UI) | `WEB_DRUG_CATALOG` (`searchDrugMatches`) | Retorna `[]`: evidencia reproducible de cobertura no total en el catálogo web curado. | **Automatizado** (`drug-selector-fuzzy.test.ts`) |
| **QA-09** | `"Tafirol"`, `"Actron"`, `"Amoxidal"` contra tabla `vademecum_presentations` (`country = 'AR'`) o `search_vademecum_ingredients` | Supabase AR / Edge `ar-vademecum-clinical` | **`NO DEMOSTRADO` / Brecha abierta**: `0 / 171` filas AR en `vademecum_presentations` y sin join de marcas en `search_vademecum_ingredients`. | **Brecha documentada** (pendiente ingesta AR y RPC de presentaciones) |
| **QA-10** | Emisión `generico=N` con `commercial_name` vacío vs. informado | `issue-prescription.service.ts` + `pdf-prescription.service.ts` | Rechaza `generico=N` sin `commercial_name` (`FarmalinkMappingError('items.0.commercialName')`) y exige `commercialName` en PDF modo `N`. | **Verificado en código** (`issue-prescription.service.ts`, `pdf-prescription.service.ts`) |

---

## 7. Criterios de salida y comunicación externa

1. **No afirmar cobertura total:** en cualquier respuesta técnica o regulatoria vinculada a Anexo 2, declarar exclusivamente los denominadores y porcentajes medidos en la sección 2 (`0 / 171` presentaciones AR en BD; `28 / 297` = `9.43%` principios publicados con mapeo de marca en UI Web sin `codProducto`; `0 / 30` en fallback Android).
2. **Higiene de comunicación externa:** no utilizar términos internos del módulo clínico farmacológico al responder a Farmalink ni en argumentos externos de homologación; remitirse exclusivamente al catálogo de principios activos, marcas comerciales y presentaciones habilitadas.
3. **Siguientes pasos requeridos para cerrar Anexo 2 (fuera del alcance de esta auditoría):**
   - Incorporar fuente oficial/licenciada vigente para Argentina (incluyendo correspondencia `codProducto` / `codDroga` del proveedor y validación contra ANMAT VNM) mediante el proceso de alta controlada de la sección 4.2.
   - Poblar y aprobar clínicamente registros `country = 'AR'` en `vademecum_presentations` (o tabla AR dedicada tras revisión DDL) y habilitar búsqueda unificada marca + principio activo con orden genérico-primero y alfabético en backend y Android.

---

## 8. Auditoría de códigos AR `codProducto` / `codDroga` (Issue `#1415` — `2026-12-29`)

**Commit base auditado (`origin/main`):** `29140e91884ff81910c7e5b52e0ddbaa844fa78c` (PR `#1406`).

### 8.1 Denominador explícito

- **Presentaciones AR auditadas en maestro regulatorio versionado:** **`0`**
- **Pares reales `codProducto` / `codDroga` cargados en `FARMALINK_AR_PRESENTATIONS`:** **`0`**
- **Sin par verificable:** **`0 / 0`** presentaciones AR en catálogo regulatorio versionado (`28 / 28` principios en `DRUG_CATALOG` / `WEB_DRUG_CATALOG` sin par `codProducto` / `codDroga`; `171 / 171` filas en `public.vademecum_presentations` son `BR`, no aplicables a AR).

### 8.2 Detalle por fuente autorizada inspeccionada en el repositorio

| Fuente inspeccionada | Presentaciones AR auditadas | Pares cargados | Sin par / motivo de exclusión |
| --- | --- | --- | --- |
| `FARMALINK_AR_PRESENTATIONS` (`apps/web/src/lib/prescriptions/issue-prescription.service.ts`) | `0` | `0` | Arreglo vacío (`[]`). Exige coincidencia única por `catalogItemId`, `catalogVersion`, `genericName`, `dosage`, `presentation` y `commercialName`. |
| `public.vademecum_presentations` (`supabase/migrations/20261209080000_create_and_seed_vademecum_presentations_br_batch1.sql`, `supabase/seed_clinical_vademecum.sql` y `data/clinical-vademecum/tables/presentations.json`) | `0` (`171` filas totales: `171` `BR`, `0` `AR`) | `0` | Excluidas `171 / 171`: jurisdicción `BR` (`medicamentos.api.br` ANVISA/CMED, vigencia `2026-10-09`), sin campos `codProducto` / `codDroga`. |
| `supabase/migrations/20261212120000_vademecum_fase_a_triage_and_review_closure.sql` | `0` | `0` | Solo contiene un check `IF EXISTS` sobre `vademecum_presentations`; no inserta filas de presentaciones. |
| `data/clinical-vademecum/tables/active_ingredients.json` | `0` presentaciones (`635` ingredientes) | `0` | Tabla clínica de principios activos sin columnas ni pares `codProducto` / `codDroga`. |
| `DRUG_CATALOG` / `WEB_DRUG_CATALOG` (`supabase/functions/_shared/medication-search.ts`, reexportado en `apps/web/src/components/doctors/medical/drug-selector-fuzzy.ts`) | `0` presentaciones regulatorias (`28` drogas, `50` marcas distintas) | `0` | `28 / 28` sin par `codProducto` / `codDroga` ni registro de presentación AR. |
| `scripts/vademecum_ar/` | `0` | `0` | Solo código de pipeline offline y tests sintéticos; `0` archivos CSV/XLSX/JSON de datos AR versionados. |
| `docs/clinical/vademecum-ar-goodman14/` y `apps/android/app/src/main/java/com/autamedica/android/domain/model/ClinicalCatalogs.kt` | `0` | `0` | `0` pares `codProducto` / `codDroga`. |
| `docs/integrations/farmalink-homologacion.md` | **Excluida (TEST)** | `0` | Contiene únicamente 1 par de recibos **TEST** (`codProducto=56800`, `codDroga=01033`, *ESFUMEL blanqueadora cr. x 20 g*, *GLICOLICOAC.ASOC.*, runs `41703530442`, `41704314290`, `41717111174`) y 1 código rechazado (`60763`, código funcional `30`). **Prohibido poblar producción desde recibos TEST.** |

### 8.3 Resultado fail-closed y pruebas asociadas

- No se inventaron ni dedujeron códigos desde ATC, AlfaBeta, marcas ni `FARMALINK_DEFAULT_PRODUCT_CODE` / `FARMALINK_DEFAULT_DRUG_CODE` (estos placeholders vacíos en `.env.example`, `apps/web/.env.example` y `docs/integrations/farmalink-homologacion.md` ya no son leídos por el runtime).
- `FARMALINK_AR_PRESENTATIONS` permanece vacío (`0` pares) y se expone vía `__testables` únicamente para verificación unitaria.
- Se ampliaron las pruebas offline en `apps/web/src/lib/prescriptions/issue-prescription.service.test.ts` y `apps/web/src/lib/prescriptions/farmalink.issue-gate.test.ts` para demostrar:
  1. `FARMALINK_AR_PRESENTATIONS` tiene `0` entradas en el código de producción.
  2. Una presentación `catalog_country: 'AR'` devuelve `farmalink_codes_missing` antes de `claim_farmalink_issue`, red, PDF o commit, incluso si existen `atc_code`, `alfabeta_code`, `commercial_name`, `brand_name`, metadatos legacy en `item.farmalink` o variables globales `FARMALINK_DEFAULT_PRODUCT_CODE` / `FARMALINK_DEFAULT_DRUG_CODE`.
- **Fuera de alcance / no realizado:** sin consultas ni envíos a Farmalink, sin correos, sin secretos/credenciales, sin producción, sin emisión real, sin merge, sin deploy y sin modificar `FARMALINK_ENABLED`. Validación exclusiva por GitHub Actions (sin build/test/lint/typecheck local).
