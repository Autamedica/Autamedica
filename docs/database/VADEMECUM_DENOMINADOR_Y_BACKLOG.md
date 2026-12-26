# Denominador Defendible y Backlog Priorizado para Completar el Vademécum Clínico (`#1325`)

- **Fecha:** 2026-12-26
- **Owner:** Dirección Médica / Ingeniería de Datos Clínicos AutaMedica
- **TTL / Revisión:** Vigente hasta cerrar las tandas de Nivel 1 o actualizar el corte contra producción `qx`
- **Issue de referencia:** `#1325` — *Vademécum: encontrar el número denominador para completarlo*
- **Carril paralelo separado (fuera de alcance aquí):** `#1326` — *curar y preparar publicación de 35 interacciones y 37 principios pendientes*
- **Commit base verificado en repositorio:** `9900a9972` (`origin/main`)
- **Fuente bibliográfica primaria:** *Goodman & Gilman: Las bases farmacológicas de la terapéutica*, 14.ª ed., McGraw Hill, ©2023 (`2.982` páginas PDF indexadas en `78` unidades; `data/clinical-vademecum/master_inventory.json`).

> [!IMPORTANT]
> **Declaración operativa (cero escrituras en producción y cero datos inventados):**
> - No se ejecutaron migraciones SQL, ni escrituras sobre producción `qxjjrpksmwwrmubhvjew`, ni publicación de las `35` interacciones o `37` principios pendientes.
> - No se inventó ninguna dosis, interacción, presentación ni lista cerrada de fármacos no verificada en fuente. Toda cifra exacta proviene del corte `qx` del `2026-12-26` (reportado en `#1325`) reconciliado 1:1 contra los artefactos versionados del repositorio (`data/clinical-vademecum/` y `supabase/migrations/202612*vademecum*`).
> - Los conteos de **capítulos (`Z`)**, **estado actual publicado/pendiente** y **brechas verificadas en selectores AR/BR** son **exactos (`0` extrapolación)**. Los conteos de **principios (`Y`)** e **interacciones (`X`) nuevos por crear** se presentan como **bandas paramétricas explícitas y auditables** calibradas sobre los `5` capítulos clínicos ya completados y validados (`CH-30`, `CH-36`, `CH-42`, `CH-57`, `CH-58`), y se congelan al entero exacto al abrir cada capítulo en su PR dedicado (`1 PR / capítulo`).

---

## 1. Resumen Ejecutivo — El Denominador Defendible (`X / Y / Z`)

Publicar las `35` interacciones y los `37` principios hoy en `pending_clinical_approval` **no completa el vademécum**: esos registros ya existen cargados en `qx` (carril `#1326`). Para responder con rigor cuánto falta en total, el denominador se fija en **3 horizontes cerrados y trazables**:

| Horizonte | Definición de universo | Capítulos (`Z`) — **exacto** | Principios activos (`Y`) | Interacciones (`X`) | Qué falta ejecutar |
| --- | --- | --- | --- | --- | --- |
| **Nivel 0 — Cierre inmediato + paridad AR/BR mínima** | Publicar elegibles ya cargados (`#1326`) + cerrar brechas de selectores AR/BR y techo nominal `Top 315` prescribibles | `0` capítulos nuevos (cierra pendientes en `16` cap. + `APP-02`) | **`315`** prescribibles (`+2` triggers = `317`) | **`520–524`** existentes (`+` las asociadas a los nuevos prescribibles) | **Carril A (`#1326`):** triar `37` principios y `35` interacciones ya cargadas (máx. `28` principios / `31` int. evaluables; `9` principios / `4` int. estructuralmente excluidos).<br>**Carril B:** `+18` prescribibles netos desde `297` (incl. `4` faltantes ya verificados en Android: `Alprazolam`, `Betametasona`, `Bisoprolol`, `Escitalopram`). |
| **Nivel 1 — DENOMINADOR OPERATIVO RECOMENDADO (Guardia y Telemedicina AR/BR Completo)** | **`Wave 0 + Wave 1`** de Goodman 14ª ed. (`25` capítulos clínicos de guardia crítica + `2` apéndices PK/interacciones; `1.125` págs PDF) + conservación de los `74` principios ya cargados en `Wave 2/3` | **`27` unidades** (`6` completas · **`21` faltantes**: **`20` capítulos clínicos `in_progress`** + `1` `APP-01` PK opcional) | **Central: `~854`** (`+518` nuevos sobre `336`)<br>Banda: **`615`** (conservador AR/BR, `+279`) a **`946`** (exhaustivo, `+610`) | **Central: `~1.253`** (`+729` nuevas sobre `524`)<br>Banda: **`876`** (conservador, `+352`) a **`1.451`** (exhaustivo, `+927`) | **`20` PRs de capítulo clínico** (`wave_1_guardia_critical`, `832` págs) + **`1` PR opcional PK** (`APP-01`, `96` págs, sin monografías nuevas) + cierre paralelo `#1326`. |
| **Nivel 2 — Vademécum Clínico Integral Goodman 14ª ed.** | **`Wave 0 + Wave 1 + Wave 2`** (`59` capítulos clínicos + `2` apéndices; `2.428` págs = `81,42%` del libro; **excluye** los `17` capítulos básicos PK/PD de `Wave 3`) | **`61` unidades** (`6` completas · **`55` faltantes**: `20` `Wave 1` + `34` `Wave 2` + `1` `APP-01`) | **Central: `~1.463`** (`+1.127` nuevos sobre `336`)<br>Banda: **`997`** (`+661`) a **`1.716`** (`+1.380`) | **Central: `~1.999`** (`+1.475` nuevas sobre `524`)<br>Banda: **`1.277`** (`+753`) a **`2.523`** (`+1.999`) | Todo Nivel 1 (`21` PRs) + **`34` PRs de especialidad** (`25` `in_progress` + `9` `pending` de `wave_2_specialty_clinical`, `1.303` págs). |

> [!TIP]
> **Recomendación ejecutiva para adopción como denominador oficial del proyecto:**
> Adoptar **Nivel 1 (Guardia y Telemedicina AR/BR Completo)** como denominador operativo de cierre de producto:
> - **Z = `27` unidades Goodman 14ª ed.** (`6` completadas, **`20` capítulos clínicos + `1` apéndice PK faltantes**).
> - **Y = `~854` principios activos** (banda defendible `615–946`; **`336` cargados** [`299` publicados + `37` pendientes], faltan **`~518` nuevos** en banda central / `~279` en cota conservadora AR/BR).
> - **X = `~1.253` interacciones clínicamente relevantes** (banda defendible `876–1.451`; **`524` cargadas** [`489` publicadas + `35` pendientes], faltan **`~729` nuevas** en banda central / `~352` en cota conservadora).
>
> **Nivel 2 (`61` unidades, `~1.463` principios, `~1.999` interacciones)** queda definido como expansión posterior de especialidades (`wave_2_specialty_clinical`), y los **`17` capítulos básicos PK/PD (`wave_3_foundational_pk_pd`, `554` págs)** quedan explícitamente **fuera de alcance monográfico**.

---

## 2. Estado Verificado (`qx` 2026-12-26 vs Repositorio `9900a9972`)

### 2.1 Reconciliación Exacta de Tablas `vademecum_*`

| Tabla Supabase (`public.*`) | Total verificado | `approved_published` | `pending_clinical_approval` | Fuente verificada en repo (`HEAD 9900a9972`) |
| --- | ---: | ---: | ---: | --- |
| `vademecum_chapters` | **78** | **3** *(en `qx`)* | **75** *(en `qx`)* | `master_inventory.json`: `6` `completed_validated`, `47` `in_progress`, `25` `pending` (`2.982` págs PDF). Ver nota sobre los `3` `approved_published` abajo. |
| `vademecum_active_ingredients` | **336** | **299** | **37** | `tables/active_ingredients.json` + `chapters/PUBLICACION.audit.json` + `PR1-PK-ENGINE-UNLOCK.audit.json`: `297` `validated_monograph` prescribibles + `2` `interaction_trigger` (`DRG-ETANOL`, `DRG-JUGO-TORONJA`); `0` stubs; `0` `extracted_pending_review`. |
| `vademecum_drug_interactions` | **524** | **489** | **35** | `tables/interactions.json` (`523` = `488` publicadas + `35` pendientes) + `+1` `INT-CH27-ETANOL-METOPROLOL` publicada en `supabase/migrations/20261213050000_vademecum_ethanol_metoprolol_interaction.sql`. |
| `vademecum_drug_families` | **114** | **107** | **7** | `tables/families.json` (`0` stubs; `7` familias sin miembros publicados: `FAM-ALQUILANTES-ONCO`, `FAM-ANTIAGREGANTES-PAR1`, `FAM-ANTIAGREGANTES-PDE`, `FAM-INHIBIDORES-CINASA-ONCO`, `FAM-INHIBIDORES-TROMBINA-PARENTERALES`, `FAM-TRIPTANOS`, `FAM-URICASAS`). |
| `vademecum_patient_context_rules` | **311** | **302** | **9** | `tables/patient_context_rules.json` (derivado del cohort aprobado). |
| `vademecum_adverse_reactions` | **191** | **182** | **9** | `tables/adverse_reactions.json` (derivado del cohort aprobado). |
| `vademecum_therapeutic_alternatives` | **118** | **114** | **4** | `tables/therapeutic_alternatives.json` (derivado del cohort aprobado). |
| `vademecum_presentations` *(capa comercial, fuera de denominador clínico)* | **171** | **0** | **171** | `tables/presentations.json` — lote 1 `BR` ANVISA/CMED (`45` principios únicos, vigencia `2026-10-09`); **`0` filas `AR`** (`docs/integrations/farmalink-cobertura-marcas-ar.md`). |
| `vademecum_patient_faq` *(capa paciente, fuera de denominador clínico)* | **80** | **0** | **80** | `tables/patient_faq.json` — `10` principios únicos, `8` preguntas/fármaco (`FASE-PREGUNTAS-PACIENTE.audit.json`). |

### 2.2 Nota sobre Acceso Solo-Lectura a `qx` y los `3` Capítulos `approved_published`

- **Limitación de entorno declarada explícitamente:** este entorno de ejecución no dispone de credenciales `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN` ni `DATABASE_URL` hacia `qxjjrpksmwwrmubhvjew`. En consecuencia, **no se ejecutó consulta directa en vivo contra `qx` desde esta sesión**. Todos los totales (`524 = 489 + 35`, `336 = 299 + 37`, `78 = 6 + 47 + 25`) coinciden al entero exacto entre el corte `qx` del `2026-12-26` documentado en `#1325` y los artefactos versionados en `HEAD 9900a9972`.
- **Explicación de `3 approved_published` en `vademecum_chapters`:** tanto `data/clinical-vademecum/scripts/build_publicacion_migration.py` (línea 56: *"Chapters are NOT published"*) como `PUBLICACION.audit.json` dejan la publicación de capítulos sin modificar. Los `3` capítulos en `approved_published` en `qx` provienen de aprobaciones previas mediante `approve_vademecum_publication` en el corte del `2026-12-06` (cuando había `4` unidades `completed_validated` en `20261206195000`: `CH-30`, `CH-36`, `CH-42`, `APP-02`). Confirmar cuáles `3` IDs exactos mantienen `approved_published` requiere ejecutar el siguiente bloque **solo-lectura** en `qx`:

```sql
-- Consulta solo-lectura reproducible para re-auditar estado actual en qxjjrpksmwwrmubhvjew
BEGIN TRANSACTION READ ONLY;

SELECT status, publication_status, count(*) AS chapters
FROM public.vademecum_chapters
GROUP BY 1, 2
ORDER BY 1, 2;

SELECT id, status, publication_status, drugs_extracted, interactions_count
FROM public.vademecum_chapters
WHERE status = 'completed_validated' OR publication_status = 'approved_published'
ORDER BY id;

SELECT monograph_status, publication_status, count(*) AS ingredients
FROM public.vademecum_active_ingredients
GROUP BY 1, 2
ORDER BY 1, 2;

SELECT publication_status, severity_tier, count(*) AS interactions
FROM public.vademecum_drug_interactions
GROUP BY 1, 2
ORDER BY 1, 2;

SELECT
    c.id AS chapter_id,
    c.guardia_wave,
    c.status AS chapter_status,
    count(DISTINCT i.id) FILTER (WHERE i.publication_status = 'approved_published') AS drugs_pub,
    count(DISTINCT i.id) FILTER (WHERE i.publication_status <> 'approved_published') AS drugs_pend,
    count(DISTINCT x.id) FILTER (WHERE x.publication_status = 'approved_published') AS ints_pub,
    count(DISTINCT x.id) FILTER (WHERE x.publication_status <> 'approved_published') AS ints_pend
FROM public.vademecum_chapters c
LEFT JOIN public.vademecum_active_ingredients i ON i.primary_chapter_id = c.id
LEFT JOIN public.vademecum_drug_interactions x ON x.source_chapter_id = c.id
GROUP BY c.id, c.guardia_wave, c.status
ORDER BY c.guardia_wave, c.id;

COMMIT;
```

---

## 3. Definición Explícita del Universo (3 Ejes)

### 3.1 Eje 1 — Capítulos de Goodman & Gilman 14ª ed. en Alcance

La taxonomía canónica de `78` unidades (`76` capítulos + `2` apéndices; `2.982` páginas PDF) ya existe en `data/clinical-vademecum/scripts/build_inventory.py` y `data/clinical-vademecum/master_inventory.json`:

| Oleada (`guardia_wave`) | Unidades | Págs PDF | Estado actual (`comp / in_prog / pend`) | Rol en el denominador |
| --- | ---: | ---: | :---: | --- |
| `wave_0_appendices` | **2** | 103 | `1 / 0 / 1` | **En alcance Nivel 1.** `APP-02` (`completed_validated`, `7p`, `48` interacciones CYP/P-gp de alta magnitud); `APP-01` (`pending`, `96p`, datos PK para enriquecer biodisponibilidad/t½/ajuste renal sin crear monografías). |
| `wave_1_guardia_critical` | **25** | 1.022 | `5 / 20 / 0` | **En alcance Nivel 1 (núcleo obligatorio).** Mayor volumen de prescripción en guardia, consultorio ambulatorio y telemedicina AR/BR y mayor riesgo iatrogénico agudo. Nota: `CH-32` (HTA, `40p`) y `CH-33` (IC, `41p`) son capítulos integradores terapéuticos que comparten gran parte de sus moléculas con `CH-14`, `CH-29`, `CH-30` y `CH-31`. |
| `wave_2_specialty_clinical` | **34** | 1.303 | `0 / 25 / 9` | **En alcance Nivel 2 (expansión de especialidades).** Farmacoterapia clínica por especialidad/órgano (dislipidemias, tiroides, gineco-obstetricia, urología, antifúngicos, antivirales, TB, inmunosupresores, oncología, ocular, dermatología). Ya tiene `72` principios (`59` pub / `13` pend) y `105` interacciones (`95` pub / `10` pend) adelantados vía `TOP181`. |
| `wave_3_foundational_pk_pd` | **17** | 554 | `0 / 2 / 15` | **Fuera de alcance monográfico.** Farmacología básica, descubrimiento de fármacos, PK/PD molecular, transportadores, microbioma, farmacogenómica, farmacovigilancia, principios generales de toxicología/inmunidad/endocrino/antimicrobianos/cáncer. Aporta solo `2` registros transversales ya cargados (`DRG-JUGO-TORONJA` en `CH-05` y `DRG-OXITOCINA` en `CH-46`). |
| **Total Goodman 14ª ed.** | **78** | **2.982** | **`6 / 47 / 25`** | **Alcance clínico útil: `27` unidades (Nivel 1) / `61` unidades (Nivel 2).** |

### 3.2 Eje 2 — Principios Activos de Uso Frecuente AR/BR y Verificación del "Top 315"

Se auditaron **todas las listas y catálogos de uso frecuente AR/BR versionados en el repositorio** contra los `336` registros de `data/clinical-vademecum/tables/active_ingredients.json`:

| Fuente / Padrón AR-BR en el repositorio | Ruta verificada | Tamaño | Cobertura actual en `vademecum_active_ingredients` | Hallazgo verificable |
| --- | --- | ---: | --- | --- |
| **Referencia nominal `Top 315`** | Citada en `apply_pr1_pk_engine.py`, `pr1_pk_engine_data.py`, `20261212150000_vademecum_pk_engine_and_blockers.sql`, PR `#1041` | `315` *(nominal)* | `297 / 315` prescribibles publicados (`94,29%`; `299 / 315` = `94,92%` con `2` triggers) | **No existe archivo maestro `top315` versionado en el repo** (`git grep` en `9900a9972`). Brecha nominal neta: **`18` prescribibles** para llegar a `315`. Útil como hito mínimo ambulatorio, no como denominador completo del vademécum. |
| **`TOP181-USO-FRECUENTE` (PR `#1024`)** | `data/clinical-vademecum/chapters/TOP181-USO-FRECUENTE.audit.json` + `scripts/top181_area*.py` | `180` *(179 Goodman + Dipirona)* | `180` integrados (`DRG-DIPIRONA` agregada con fuente ANVISA/EMA en `20261212120000`) | Verificado el límite de fuente: fármacos de uso masivo AR/BR ausentes de Goodman 14ª ed. (ej. **Dipirona / Metamizol**) requieren fuente regulatoria oficial citada (ANVISA bula / ANMAT prospecto / EMA SmPC), nunca datos inventados. |
| **`WEB_DRUG_CATALOG` (Web AR/BR)** | `apps/web/src/components/doctors/medical/drug-selector-fuzzy.ts` | `28` principios | **`28 / 28` (`100,00%`)** en `approved_published` | Sin brechas de principios activos frente al catálogo web actual. |
| **Android `COMMON_MEDICATIONS`** | `apps/android/.../domain/model/ClinicalCatalogs.kt` | `30` ítems | `28 / 30` cubiertos (`Salbutamol aerosol 100 mcg` mapea a `DRG-SALBUTAMOL`); **`2` ausentes** | Faltantes verificados: **`Alprazolam`** (`CH-22`) y **`Betametasona`** (`CH-50`). |
| **Android `COMMON_DRUG_STEMS`** | `apps/android/.../prescriptions/DrugSelectorUiHelpers.kt` | `62` stems extra | **`4` principios activos ausentes** de los `336` cargados (`3` restantes son alias PT/clase: `Anlodipino`, `Dabigatrana`, `Insulina`) | Faltantes verificados: **`Alprazolam`** (`CH-22`), **`Betametasona`** (`CH-50`), **`Bisoprolol`** (`CH-14`) y **`Escitalopram`** (`CH-18`). |
| **Catálogos comerciales AR (PAMI CKAN / Farmalink / ANMAT)** | `docs/integrations/farmalink-cobertura-marcas-ar.md`, `scripts/vademecum_ar/` | `0` filas `AR` en `vademecum_presentations` | `0 / 336` con presentación comercial `AR` versionada (`45 / 336` con lote 1 `BR`) | Capa comercial separada del denominador clínico de principios/interacciones; no confundir existencia de monografía clínica con registro comercial ANMAT/ANVISA. |

### 3.3 Eje 3 — Interacciones Clínicamente Relevantes y Calibración Empírica

- **Criterio de inclusión:** solo interacciones clínicamente accionables (`contraindicated`, `major_action_required`, `moderate_monitor`, `minor`) documentadas con fuente explícita (Goodman & Gilman 14ª ed. — texto del capítulo o Apéndice II Cuadros AII-1/AII-2 — o etiqueta regulatoria citada), modeladas por par fármaco–fármaco o fármaco–familia (incluyendo familias PK multi-membresía `pk_classifier_families` habilitadas en PR `#1041`), sin duplicar pares simétricos (`_int_semantic_key`).
- **Distribución actual de severidad (`524` cargadas):** `94` `contraindicated` (`17,9%`), `292` `major_action_required` (`55,7%`), `123` `moderate_monitor` (`23,5%`, incl. `INT-CH27-ETANOL-METOPROLOL`), `15` `minor` (`2,9%`).
- **Base empírica de calibración (`5` capítulos clínicos `completed_validated` en `wave_1_guardia_critical` + `APP-02`):**

| Unidad completada | Págs PDF | Principios totales (`Pub + Pend`) | Principios / pág | Interacciones (`Pub + Pend`) | Interacciones / principio | Ctx / RAM / Alt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `CH-30` (Renina-angiotensina) | 42 | 21 (`21+0`) | `0,500` | 27 (`27+0`) | `1,29` | 10 / 7 / 6 |
| `CH-36` (Coagulación/antiagregantes) | 39 | 36 (`22+14`) | `0,923` | 52 (`45+7`) | `1,44` | 20 / 10 / 12 |
| `CH-42` (Inflamación/fiebre/dolor/gota) | 57 | 34 (`31+3`) | `0,596` | 77 (`76+1`) | `2,26` | 44 / 22 / 13 |
| `CH-57` (Quinolonas/sulfas/nitroimidazoles) | 16 | 17 (`15+2`) | `1,063` | 29 (`29+0`) | `1,71` | 21 / 16 / 10 |
| `CH-58` (β-lactámicos/glucopéptidos) | 36 | 45 (`43+2`) | `1,250` | 27 (`27+0`) | `0,60` | 23 / 17 / 15 |
| **Total `5` capítulos clínicos completos** | **190** | **153 (`132+21`)** | **`0,805`** *(mediana `0,923`)* | **212 (`204+8`)** | **`1,39`** *(mediana `1,44`)* | **118 / 72 / 56** |
| `APP-02` (Apéndice II interacciones) | 7 | 0 | — | 48 (`33+15`) | — | 2 / 0 / 0 |

**Fórmula explícita de la banda paramétrica (auditable, sin cifras ocultas):**
- **Banda conservadora (cota prescriptible AR/BR):** `0,50` principios/pág (mínimo observado, `CH-30`) y `1,30` interacciones/principio en `Wave 1`; en `Wave 2`, factor `0,70` (`0,35` principios/pág) y `1,10` int./principio.
- **Banda central empírica (denominador de planificación):** `0,8053` principios/pág (`153 / 190`, media ponderada exacta de los 5 capítulos completados) y `1,40` interacciones/principio en `Wave 1`; en `Wave 2`, factor de densidad de especialidad `0,65` (`0,523` principios/pág) y `1,25` int./principio.
- **Banda exhaustiva (cobertura integral Goodman 14e):** `0,923` principios/pág (mediana `CH-36`, acotada por debajo del atípico `CH-58` de cefalosporinas) y `1,50` int./principio en `Wave 1`; factor `0,70` y `1,40` int./principio en `Wave 2`.
- **Ajuste antiduplicación en capítulos integradores (`CH-32` HTA y `CH-33` IC):** factor `0,35` en principios primarios nuevos (porque IECA/ARA2, diuréticos, betabloqueantes y calcioantagonistas ya pertenecen a `CH-14/29/30/31`) y `1,80` int./principio en combinaciones clínicas específicas.
- **En toda unidad:** `objetivo = max(cargados_actuales, redondeo(págs × densidad))` y `faltante_nuevo = objetivo - cargados_actuales`. Nunca se resta ni descarta contenido ya cargado.

---

## 4. Separación Estricta: (A) Publicar lo Ya Cargado (`#1326`) vs (B) Crear Contenido Nuevo

### 4.1 Carril A — Desglose Exacto de los `37` Principios y `35` Interacciones Pendientes (NO Crea Contenido Nuevo)

Todos los registros pendientes ya existen en `vademecum_active_ingredients` y `vademecum_drug_interactions`. Su auditoría individual y eventual migración de publicación pertenecen al carril independiente **`#1326`** (requiere autorización explícita de Eduardo por lote).

| Subgrupo (`37` principios pendientes) | Principios | Interacciones pendientes bloqueadas | Situación regulatoria / gate de dosis (`PUBLICACION.audit.json` + `FASE-A-TRIAGE-CLOSURE.audit.json`) | IDs exactos |
| --- | ---: | ---: | --- | --- |
| **A — Cerrados en Fase A (fuera de publicación)** | **6** | **0** | Triados y documentados en `FASE-A-TRIAGE-CLOSURE.audit.json`: no aplica monoterapia (`DRG-SULFAMETOXAZOL`), no comercializado/vet (`DRG-CLOXACILINA`), retirado ANVISA/EMA (`DRG-ACIDO-NALIDIXICO`), discontinuado 2020 (`DRG-BETRIXABAN`), investigacional fase III (`DRG-CIRAPARANTAG`), tópico cualitativo sin cifra (`DRG-BACITRACINA`). | `DRG-ACIDO-NALIDIXICO`, `DRG-BACITRACINA`, `DRG-BETRIXABAN`, `DRG-CIRAPARANTAG`, `DRG-CLOXACILINA`, `DRG-SULFAMETOXAZOL` |
| **B — Solo Apéndice II (sin monografía en capítulo)** | **3** | **4** | Presentes únicamente en Cuadros AII-1/AII-2 pp. 2977–2982 (`TOP181-USO-FRECUENTE.audit.json`); sin monografía ni posología adulta en Goodman Cap. 21/63 (`Telaprevir` discontinuado; `Pridopidina` investigacional). | `DRG-DASABUVIR`, `DRG-PRIDOPIDINA`, `DRG-TELAPREVIR` |
| **C — Legacy con texto descriptivo sin cifra numérica** | **15** | **7** | De los `17` retornados de aprobaciones legacy del `2026-12-06` (`PUBLICACION.audit.json`), `2` ya se desbloquearon en PR `#1041` (`DRG-ENOXAPARINA`, `DRG-ETORICOXIB`). Quedan `15` (mayoritariamente hospitalarios de `CH-36` y `CH-42`) que requieren dosis numérica verificada en openFDA/ANVISA/ANMAT o cierre explícito. | `DRG-ACIDO-SALICILICO`, `DRG-ANDEXANET-ALFA`, `DRG-ARGATROBAN`, `DRG-BIVALIRUDINA`, `DRG-DALTEPARINA`, `DRG-DESIRUDINA`, `DRG-DIPIRIDAMOL`, `DRG-ESTREPTOCINASA`, `DRG-LEPIRUDINA`, `DRG-PEGLOTICASA`, `DRG-RASBURICASA`, `DRG-RETEPLASA`, `DRG-TENECTEPLASA`, `DRG-TINZAPARINA`, `DRG-VORAPAXAR` |
| **D — Validados abiertos con `guardia_adult_dosing IS NULL`** | **13** | **24** | Monografías validadas sin dosis numérica en Goodman 14ª ed.; principal fuente de interacciones dormidas (`24/35`). Evaluables en `#1326` con openFDA/ANVISA/EMA/ANMAT (sin aflojar el gate de dosis). | `DRG-BALSALAZIDA`, `DRG-BUSPIRONA`, `DRG-CICLOFOSFAMIDA`, `DRG-ELETRIPTAN`, `DRG-MIDOSTAURINA`, `DRG-NELFINAVIR`, `DRG-NISOLDIPINO`, `DRG-OLSALAZINA`, `DRG-RIBOCICLIB`, `DRG-SIROLIMUS`, `DRG-TELITROMICINA`, `DRG-TOLTERODINA`, `DRG-VENETOCLAX` |
| **Total Carril A (`#1326`)** | **37** | **35** | **Máximo evaluable: `28` principios (`C+D`) y `31` interacciones.** **`9` principios (`A+B`) y `4` interacciones son estructuralmente no publicables sin nueva evidencia regulatoria.** | `6 + 3 + 15 + 13 = 37` |

### 4.2 Mapa Exacto de los `17` Principios que Bloquean las `35 / 35` Interacciones Pendientes

El **100 % (`35/35`)** de las interacciones hoy en `pending_clinical_approval` están bloqueadas por exactamente **`17` principios activos pendientes** (`3` de subgrupo B, `3` de subgrupo C y `11` de subgrupo D; los otros `20` principios pendientes no bloquean ninguna interacción):

| Principio activo (`id`) | Denominación (`inn_es`) | Capítulo | Prioridad | Subgrupo pendiente | Interacciones bloqueadas | IDs de interacciones pendientes |
| --- | --- | --- | --- | --- | ---: | --- |
| `DRG-RIBOCICLIB` | Ribociclib | `CH-71` | `high` | D — `NULL` abierto | 4 | `INT-APP02-037`, `INT-T181-A5-064`, `INT-T181-A5-065`, `INT-T181-A5-066` |
| `DRG-VORAPAXAR` | Vorapaxar | `CH-36` | `medium` | C — Legacy texto sin cifra | 4 | `INT-CH36-032`, `INT-CH36-033`, `INT-CH36-034`, `INT-CH36-035` |
| `DRG-ELETRIPTAN` | Eletriptán | `CH-15` | `medium` | D — `NULL` abierto | 3 | `INT-APP02-007`, `INT-T181-A4-020`, `INT-T181-A4-021` |
| `DRG-NISOLDIPINO` | Nisoldipino | `CH-31` | `medium` | D — `NULL` abierto | 3 | `INT-APP02-043`, `INT-T181-A2-035`, `INT-T181-A2-036` |
| `DRG-SIROLIMUS` | Sirolimús | `CH-39` | `high` | D — `NULL` abierto | 3 | `INT-APP02-018`, `INT-T181-A5-016`, `INT-T181-A5-057` |
| `DRG-ANDEXANET-ALFA` | Andexanet alfa | `CH-36` | `critical` | C — Legacy texto sin cifra | 2 | `INT-CH36-011`, `INT-CH36-012` |
| `DRG-BUSPIRONA` | Buspirona | `CH-18` | `medium` | D — `NULL` abierto | 2 | `INT-APP02-005`, `INT-T181-A4-029` |
| `DRG-MIDOSTAURINA` | Midostaurina | `CH-71` | `medium` | D — `NULL` abierto | 2 | `INT-APP02-011`, `INT-T181-A5-068` |
| `DRG-NELFINAVIR` | Nelfinavir | `CH-64` | `low` | D — `NULL` abierto | 2 | `INT-APP02-034`, `INT-T181-A3-003` |
| `DRG-TELAPREVIR` | Telaprevir | `CH-63` | `low` | B — Solo Apéndice II | 2 | `INT-APP02-019`, `INT-T181-A5-037` |
| `DRG-VENETOCLAX` | Venetoclax | `CH-71` | `high` | D — `NULL` abierto | 2 | `INT-APP02-023`, `INT-T181-A5-067` |
| `DRG-ARGATROBAN` | Argatrobán | `CH-36` | `high` | C — Legacy texto sin cifra | 1 | `INT-CH36-004` |
| `DRG-CICLOFOSFAMIDA` | Ciclofosfamida | `CH-70` | `high` | D — `NULL` abierto | 1 | `INT-CH42-029` |
| `DRG-DASABUVIR` | Dasabuvir | `CH-63` | `low` | B — Solo Apéndice II | 1 | `INT-APP02-031` |
| `DRG-PRIDOPIDINA` | Pridopidina | `CH-21` | `low` | B — Solo Apéndice II | 1 | `INT-APP02-010` |
| `DRG-TELITROMICINA` | Telitromicina | `CH-60` | `low` | D — `NULL` abierto | 1 | `INT-APP02-039` |
| `DRG-TOLTERODINA` | Tolterodina | `CH-11` | `medium` | D — `NULL` abierto | 1 | `INT-APP02-020` |
| **Total (`17` bloqueadores)** | — | — | — | `3` B · `3` C · `11` D | **35** | **100 % de las `35` interacciones pendientes** |

### 4.3 Contraste Carril A (`#1326`) vs Carril B (Contenido Nuevo)

- **Cerrar `#1326` completo** (en el techo máximo teórico de los `28` evaluables) llevaría el catálogo publicado de `299` → hasta `327` principios (`325` prescribibles + `2` triggers) y de `489` → hasta `520` interacciones, pero dejaría intactos **`0` capítulos nuevos completados** (`6 / 27` en Nivel 1) y **`0` de los `4` principios faltantes en el selector Android**.
- **Completar el vademécum (Carril B)** exige crear contenido nuevo capítulo por capítulo (`20` PRs de capítulo en Nivel 1; `+34` en Nivel 2) con monografías, interacciones, reglas de contexto, RAM y alternativas terapéuticas citadas en fuente.

---

## 5. Tabla Completa de Faltantes por Capítulo (Todas las `78` Unidades de Goodman & Gilman 14ª ed.)

> **Convenciones de tabla:**
> - Conteos `Pub+Pend` verificados contra `data/clinical-vademecum/` (`HEAD 9900a9972`) + `20261213050000` (`INT-CH27-ETANOL-METOPROLOL`), idénticos al corte `qx` `2026-12-26` (`299+37 = 336` principios; `489+35 = 524` interacciones).
> - La columna *Faltante nuevo est.* muestra la **banda central empírica** (Sección 3.3), separada de los pendientes ya cargados (`#1326`). En capítulos `completed_validated`, el faltante nuevo es `+0 / +0`.

### 5.1 `wave_0_appendices` — Apéndices Transversales (`2` unidades — Alcance Nivel 1)

| ID | Págs PDF | Estado | Princ. (`Pub+Pend`) | Interacc. (`Pub+Pend`) | Ctx / RAM / Alt | Faltante nuevo est. (Princ. / Interacc.) | Título (Goodman 14ª ed.) y notas |
| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| `APP-01` | 2881–2976 (96p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | PK ref (`+0` / `+0`) | APÉNDICE I: Diseño y optimización de regímenes de dosificación, Datos farmacocinéticos — Tablas PK; enriquece parámetros sin crear monografías nuevas |
| `APP-02` | 2977–2983 (7p) | `completed_validated` | 0+0 (0) | 33+15 (48) | 2 / 0 / 0 | `+0` / `+0` (completo) | APÉNDICE II: Interacciones farmacológicas — `15` int. en `pending` dependen de fármacos en `#1326` |
| **Subtotal Wave 0 (2)** | **103p** | — | **0+0 (0)** | **33+15 (48)** | **2 / 0 / 0** | **`+0` / `+0`** | — |

### 5.2 `wave_1_guardia_critical` — Guardia Crítica y Telemedicina AR/BR (`25` capítulos — Alcance Nivel 1)

| ID | Págs PDF | Estado | Princ. (`Pub+Pend`) | Interacc. (`Pub+Pend`) | Ctx / RAM / Alt | Faltante nuevo est. (Princ. / Interacc.) | Título (Goodman 14ª ed.) y notas |
| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| `CH-14` | 446–512 (67p) | `in_progress` | 7+0 (7) | 8+0 (8) | 3 / 4 / 1 | `+47` / `+68` | CAPÍTULO 14: Agonistas y antagonistas adrenérgicos — Brecha Android: `Bisoprolol` |
| `CH-18` | 620–641 (22p) | `in_progress` | 8+1 (9) | 5+1 (6) | 5 / 5 / 3 | `+9` / `+19` | CAPÍTULO 18: Farmacoterapia de la depresión y trastornos por ansiedad — Brecha Android: `Escitalopram` |
| `CH-19` | 642–693 (52p) | `in_progress` | 5+0 (5) | 6+0 (6) | 5 / 5 / 2 | `+37` / `+53` | CAPÍTULO 19: Farmacoterapia de la psicosis y la manía |
| `CH-20` | 694–749 (56p) | `in_progress` | 8+0 (8) | 12+0 (12) | 7 / 5 / 4 | `+37` / `+51` | CAPÍTULO 20: Farmacoterapia de las epilepsias |
| `CH-22` | 779–807 (29p) | `in_progress` | 5+0 (5) | 3+0 (3) | 3 / 1 / 2 | `+18` / `+29` | CAPÍTULO 22: Hipnóticos y sedantes — Brecha Android: `Alprazolam` |
| `CH-23` | 808–863 (56p) | `in_progress` | 6+0 (6) | 8+0 (8) | 5 / 2 / 4 | `+39` / `+55` | CAPÍTULO 23: Analgésicos opioides |
| `CH-25` | 905–933 (29p) | `in_progress` | 2+0 (2) | 2+0 (2) | 2 / 1 / 1 | `+21` / `+30` | CAPÍTULO 25: Anestésicos locales |
| `CH-29` | 1028–1081 (54p) | `in_progress` | 5+0 (5) | 14+0 (14) | 4 / 5 / 1 | `+38` / `+46` | CAPÍTULO 29: Fármacos que afectan la función excretora renal |
| `CH-30` | 1082–1123 (42p) | `completed_validated` | 21+0 (21) | 27+0 (27) | 10 / 7 / 6 | `+0` / `+0` (completo) | CAPÍTULO 30: Renina y angiotensina |
| `CH-31` | 1124–1158 (35p) | `in_progress` | 5+1 (6) | 5+0 (5) | 4 / 4 / 1 | `+22` / `+34` | CAPÍTULO 31: Tratamiento de la cardiopatía isquémica |
| `CH-32` | 1159–1198 (40p) | `in_progress` | 0+0 (0) | 1+0 (1) | 4 / 0 / 0 | `+11` / `+19` | CAPÍTULO 32: Tratamiento de la hipertensión — Cap. integrador (factor `0,35` para evitar doble conteo con `CH-14/29/30/31`) |
| `CH-33` | 1199–1239 (41p) | `in_progress` | 2+0 (2) | 2+0 (2) | 7 / 2 / 2 | `+10` / `+20` | CAPÍTULO 33: Tratamiento de la insuficiencia cardiaca — Cap. integrador (factor `0,35` para evitar doble conteo con `CH-14/29/30/31`) |
| `CH-34` | 1240–1288 (49p) | `in_progress` | 3+0 (3) | 12+0 (12) | 5 / 5 / 1 | `+36` / `+43` | CAPÍTULO 34: Fármacos antiarrítmicos |
| `CH-36` | 1316–1354 (39p) | `completed_validated` | 22+14 (36) | 45+7 (52) | 20 / 10 / 12 | `+0` / `+0` (completo) | CAPÍTULO 36: Coagulación sanguínea y fármacos anticoagulantes, fibrinolíticos y antiagregantes plaquetarios |
| `CH-42` | 1537–1593 (57p) | `completed_validated` | 31+3 (34) | 76+1 (77) | 44 / 22 / 13 | `+0` / `+0` (completo) | CAPÍTULO 42: Farmacoterapia de la inflamación, fiebre, dolor y gota |
| `CH-43` | 1594–1629 (36p) | `in_progress` | 6+0 (6) | 2+0 (2) | 4 / 1 / 2 | `+23` / `+39` | CAPÍTULO 43: Histamina, bradicinina y sus antagonistas |
| `CH-44` | 1630–1679 (50p) | `in_progress` | 9+0 (9) | 14+0 (14) | 6 / 5 / 2 | `+31` / `+42` | CAPÍTULO 44: Farmacología pulmonar |
| `CH-50` | 1874–1911 (38p) | `in_progress` | 4+0 (4) | 8+0 (8) | 5 / 2 / 3 | `+27` / `+35` | CAPÍTULO 50: Hormona adrenocorticotrópica, esteroides suprarrenales y corteza suprarrenal — Brecha Android: `Betametasona` |
| `CH-51` | 1912–1959 (48p) | `in_progress` | 10+0 (10) | 21+0 (21) | 24 / 12 / 6 | `+29` / `+34` | CAPÍTULO 51: Páncreas endocrino y farmacoterapia de la diabetes mellitus y la hipoglucemia |
| `CH-53` | 2003–2027 (25p) | `in_progress` | 8+0 (8) | 16+1 (17) | 5 / 3 / 4 | `+12` / `+11` | CAPÍTULO 53: Farmacología del tubo digestivo |
| `CH-54` | 2028–2084 (57p) | `in_progress` | 5+0 (5) | 5+0 (5) | 9 / 6 / 1 | `+41` / `+59` | CAPÍTULO 54: Motilidad gastrointestinal y flujo del agua, vómito y enfermedad biliar y pancreática |
| `CH-57` | 2127–2142 (16p) | `completed_validated` | 15+2 (17) | 29+0 (29) | 21 / 16 / 10 | `+0` / `+0` (completo) | CAPÍTULO 57: Fármacos que alteran el DNA, sulfonamidas, quinolonas y nitroimidazoles |
| `CH-58` | 2143–2178 (36p) | `completed_validated` | 43+2 (45) | 27+0 (27) | 23 / 17 / 15 | `+0` / `+0` (completo) | CAPÍTULO 58: Fármacos que alteran la envoltura celular, antibacterianos β-lactámicos, glucopéptidos y lipopéptidos |
| `CH-59` | 2179–2200 (22p) | `in_progress` | 3+0 (3) | 3+0 (3) | 8 / 4 / 1 | `+15` / `+22` | CAPÍTULO 59: Antibacterianos diversos, aminoglucósidos, polimixinas, antisépticos urinarios, bacteriófagos |
| `CH-60` | 2201–2226 (26p) | `in_progress` | 5+1 (6) | 9+0 (9) | 5 / 4 / 3 | `+15` / `+20` | CAPÍTULO 60: Inhibidores de la síntesis de proteínas |
| **Subtotal Wave 1 (25)** | **1022p** | — | **238+24 (262)** | **360+10 (370)** | **238 / 148 / 100** | **`+518` / `+729`** | — |

### 5.3 `wave_2_specialty_clinical` — Farmacoterapia Clínica por Especialidad (`34` capítulos — Alcance Nivel 2)

| ID | Págs PDF | Estado | Princ. (`Pub+Pend`) | Interacc. (`Pub+Pend`) | Ctx / RAM / Alt | Faltante nuevo est. (Princ. / Interacc.) | Título (Goodman 14ª ed.) y notas |
| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| `CH-11` | 364–391 (28p) | `in_progress` | 1+1 (2) | 1+0 (1) | 3 / 0 / 0 | `+13` / `+18` | CAPÍTULO 11: Agonistas y antagonistas de los receptores muscarínicos |
| `CH-12` | 392–415 (24p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+13` / `+16` | CAPÍTULO 12: Inhibidores y reactivadores anticolinesterásicos |
| `CH-13` | 416–445 (30p) | `in_progress` | 3+0 (3) | 2+0 (2) | 1 / 1 / 1 | `+13` / `+18` | CAPÍTULO 13: Unión neuromuscular y ganglios del sistema nervioso autónomo; nicotina, relajantes musculares y espasmolíticos |
| `CH-15` | 513–552 (40p) | `in_progress` | 0+1 (1) | 0+2 (2) | 2 / 0 / 0 | `+20` / `+24` | CAPÍTULO 15: 5-hidroxitriptamina (serotonina) y dopamina |
| `CH-21` | 750–778 (29p) | `in_progress` | 2+1 (3) | 1+0 (1) | 1 / 3 / 0 | `+12` / `+18` | CAPÍTULO 21: Tratamiento de los trastornos degenerativos del sistema nervioso central |
| `CH-24` | 864–904 (41p) | `in_progress` | 2+0 (2) | 2+0 (2) | 1 / 1 / 1 | `+19` / `+24` | CAPÍTULO 24: Anestésicos generales y gases terapéuticos |
| `CH-26` | 934–960 (27p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+14` / `+18` | CAPÍTULO 26: Cannabinoides |
| `CH-27` | 961–983 (23p) | `in_progress` | 1+0 (1) | 2+0 (2) | 2 / 0 / 0 | `+11` / `+13` | CAPÍTULO 27: Etanol — Incluye `+1` int. publicada `INT-CH27-ETANOL-METOPROLOL` (`20261213050000`) |
| `CH-28` | 984–1027 (44p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+23` / `+29` | CAPÍTULO 28: Trastornos por consumo de fármacos y adicción |
| `CH-35` | 1289–1315 (27p) | `in_progress` | 1+0 (1) | 4+0 (4) | 3 / 1 / 1 | `+13` / `+14` | CAPÍTULO 35: Tratamiento de la hipertensión arterial pulmonar |
| `CH-37` | 1355–1389 (35p) | `in_progress` | 9+0 (9) | 20+0 (20) | 11 / 4 / 4 | `+9` / `+2` | CAPÍTULO 37: Tratamiento farmacológico para dislipidemias |
| `CH-39` | 1423–1468 (46p) | `in_progress` | 4+1 (5) | 6+1 (7) | 1 / 2 / 0 | `+19` / `+23` | CAPÍTULO 39: Inmunodepresores, inmunomodulación y tolerancia |
| `CH-40` | 1469–1509 (41p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+21` / `+26` | CAPÍTULO 40: Inmunoglobulinas y vacunas |
| `CH-45` | 1680–1722 (43p) | `in_progress` | 2+0 (2) | 2+0 (2) | 2 / 0 / 0 | `+21` / `+27` | CAPÍTULO 45: Fármacos hematopoyéticos, factores de crecimiento, minerales y vitaminas |
| `CH-47` | 1759–1794 (36p) | `in_progress` | 3+0 (3) | 11+0 (11) | 10 / 4 / 3 | `+16` / `+13` | CAPÍTULO 47: Fármacos tiroideos y antitiroideos |
| `CH-48` | 1795–1853 (59p) | `in_progress` | 1+0 (1) | 0+0 (0) | 5 / 1 / 0 | `+30` / `+39` | CAPÍTULO 48: Estrógenos, progestágenos y el aparato reproductor femenino |
| `CH-49` | 1854–1873 (20p) | `in_progress` | 3+0 (3) | 2+0 (2) | 1 / 2 / 1 | `+7` / `+10` | CAPÍTULO 49: Andrógenos y aparato reproductor masculino |
| `CH-52` | 1960–2002 (43p) | `in_progress` | 1+0 (1) | 2+0 (2) | 3 / 1 / 0 | `+22` / `+27` | CAPÍTULO 52: Fármacos que modifican la homeostasis de iones minerales y el recambio óseo |
| `CH-55` | 2085–2109 (25p) | `in_progress` | 2+2 (4) | 4+0 (4) | 4 / 2 / 2 | `+9` / `+12` | CAPÍTULO 55: Farmacoterapia de las enfermedades inflamatorias del intestino |
| `CH-61` | 2227–2264 (38p) | `in_progress` | 7+0 (7) | 15+2 (17) | 7 / 3 / 2 | `+13` / `+8` | CAPÍTULO 61: Fármacos antimicóticos |
| `CH-62` | 2265–2296 (32p) | `in_progress` | 3+0 (3) | 4+0 (4) | 2 / 2 / 1 | `+14` / `+17` | CAPÍTULO 62: Fármacos antivirales (no retrovirales) |
| `CH-63` | 2297–2330 (34p) | `in_progress` | 0+2 (2) | 0+0 (0) | 0 / 0 / 0 | `+16` / `+22` | CAPÍTULO 63: Tratamiento de la hepatitis viral (HBV, HCV) |
| `CH-64` | 2331–2371 (41p) | `in_progress` | 3+1 (4) | 6+0 (6) | 0 / 2 / 0 | `+17` / `+20` | CAPÍTULO 64: Fármacos antirretrovirales y tratamiento de la infección por VIH |
| `CH-65` | 2372–2419 (48p) | `in_progress` | 4+0 (4) | 8+0 (8) | 6 / 5 / 0 | `+21` / `+23` | CAPÍTULO 65: Quimioterapia de la tuberculosis y de las micobacterias no tuberculosas, incluida la lepra |
| `CH-66` | 2420–2453 (34p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+18` / `+22` | CAPÍTULO 66: Quimioterapia del paludismo |
| `CH-67` | 2454–2482 (29p) | `in_progress` | 1+0 (1) | 1+0 (1) | 0 / 1 / 0 | `+14` / `+18` | CAPÍTULO 67: Quimioterapia de las infecciones por protozoarios, Amebiasis, giardiasis, tricomoniasis, tripanosomiasis, leishmaniosis y otras infecciones por protozoarios |
| `CH-68` | 2483–2502 (20p) | `in_progress` | 3+0 (3) | 2+0 (2) | 3 / 2 / 2 | `+7` / `+10` | CAPÍTULO 68: Quimioterapia de las infecciones por helmintos |
| `CH-70` | 2515–2586 (72p) | `in_progress` | 2+1 (3) | 0+0 (0) | 2 / 2 / 0 | `+35` / `+48` | CAPÍTULO 70: Citotóxicos y antimetabolitos |
| `CH-71` | 2587–2651 (65p) | `in_progress` | 0+3 (3) | 0+5 (5) | 1 / 3 / 0 | `+31` / `+37` | CAPÍTULO 71: Inhibidores de la proteína cinasa y moléculas pequeñas dirigidas a esta vía |
| `CH-72` | 2652–2688 (37p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+19` / `+24` | CAPÍTULO 72: Anticuerpos, linfocitos T CAR y proteínas para tratar el cáncer |
| `CH-73` | 2689–2717 (29p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+15` / `+19` | CAPÍTULO 73: Hormonas, antagonistas de receptor hormonal y fármacos relacionados para el tratamiento del cáncer |
| `CH-74` | 2718–2759 (42p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+22` / `+28` | CAPÍTULO 74: Farmacología ocular |
| `CH-75` | 2760–2821 (62p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | `+32` / `+40` | CAPÍTULO 75: Farmacología dermatológica |
| `CH-76` | 2822–2880 (59p) | `in_progress` | 1+0 (1) | 0+0 (0) | 0 / 0 / 0 | `+30` / `+39` | CAPÍTULO 76: Toxicología ambiental |
| **Subtotal Wave 2 (34)** | **1303p** | — | **59+13 (72)** | **95+10 (105)** | **71 / 42 / 18** | **`+609` / `+746`** | — |

### 5.4 `wave_3_foundational_pk_pd` — Fundamentos PK/PD y Ciencias Básicas (`17` capítulos — Fuera de Alcance Monográfico)

| ID | Págs PDF | Estado | Princ. (`Pub+Pend`) | Interacc. (`Pub+Pend`) | Ctx / RAM / Alt | Faltante nuevo est. (Princ. / Interacc.) | Título (Goodman 14ª ed.) y notas |
| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| `CH-01` | 2–36 (35p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 1: Descubrimiento de fármacos, de las plantas medicinales al diseño de fármacos asistido por computadora |
| `CH-02` | 37–75 (39p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 2: Farmacocinética, la dinámica de la absorción, distribución, metabolismo y eliminación de los fármacos |
| `CH-03` | 76–137 (62p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 3: Farmacodinámica, mecanismos moleculares de la acción farmacológica |
| `CH-04` | 138–176 (39p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 4: Transportadores de membrana y respuestas a los fármacos |
| `CH-05` | 177–212 (36p) | `in_progress` | 1+0 (1) | 1+0 (1) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 5: Metabolismo de los fármacos — Trigger `DRG-JUGO-TORONJA` ya cargado (`interaction_trigger`) |
| `CH-06` | 213–233 (21p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 6: Microbioma gastrointestinal y respuesta a los fármacos |
| `CH-07` | 234–260 (27p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 7: Farmacogenética y farmacogenómica |
| `CH-08` | 261–278 (18p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 8: Seguridad de los fármacos después de la comercialización |
| `CH-09` | 279–303 (25p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 9: Principios de toxicología clínica |
| `CH-10` | 304–363 (60p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 10: Neurotransmisión, los sistemas nerviosos autónomo y somático motor |
| `CH-16` | 553–591 (39p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 16: Neurotransmisión en el sistema nervioso central |
| `CH-17` | 592–619 (28p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 17: La barrera hematoencefálica y su influencia en el transporte de fármacos al cerebro |
| `CH-38` | 1390–1422 (33p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 38: Introducción a la inmunidad y a la inflamación |
| `CH-41` | 1510–1536 (27p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 41: Autacoides derivados de lípidos, eicosanoides y factor activador de plaquetas |
| `CH-46` | 1723–1758 (36p) | `in_progress` | 1+0 (1) | 0+0 (0) | 0 / 1 / 0 | Fuera de alcance | CAPÍTULO 46: Introducción a la endocrinología, el eje hipotálamo-hipófisis — `DRG-OXITOCINA` ya cargada |
| `CH-56` | 2110–2126 (17p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 56: Principios generales del tratamiento antimicrobiano |
| `CH-69` | 2503–2514 (12p) | `pending` | 0+0 (0) | 0+0 (0) | 0 / 0 / 0 | Fuera de alcance | CAPÍTULO 69: Principios generales en la farmacoterapia para cáncer |
| **Subtotal Wave 3 (17)** | **554p** | — | **2+0 (2)** | **1+0 (1)** | **0 / 1 / 0** | Fuera de alcance | — |

### 5.5 Consolidado General (`78 / 78` Unidades)

| Oleada | Unidades (`Comp / InProg / Pend`) | Págs PDF | Principios (`Pub + Pend = Total`) | Interacciones (`Pub + Pend = Total`) | Ctx / RAM / Alt | Faltante nuevo est. central (Princ. / Interacc.) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `wave_0_appendices` | `2` (`1 / 0 / 1`) | 103 | `0 + 0 = 0` | `33 + 15 = 48` | `2 / 0 / 0` | `+0` / `+0` *(PK ref)* |
| `wave_1_guardia_critical` | `25` (`5 / 20 / 0`) | 1.022 | `238 + 24 = 262` | `360 + 10 = 370` | `238 / 148 / 100` | **`+518`** / **`+729`** |
| **Subtotal Nivel 1 (`Wave 0 + Wave 1`)** | **`27` (`6 / 20 / 1`)** | **1.125** | **`238 + 24 = 262`** | **`393 + 25 = 418`** | **`240 / 148 / 100`** | **`+518` / `+729`** *(total vademécum `~854` / `~1.253`)* |
| `wave_2_specialty_clinical` | `34` (`0 / 25 / 9`) | 1.303 | `59 + 13 = 72` | `95 + 10 = 105` | `71 / 42 / 18` | **`+609`** / **`+746`** |
| **Subtotal Nivel 2 (`Wave 0 + 1 + 2`)** | **`61` (`6 / 45 / 10`)** | **2.428** | **`297 + 37 = 334`** | **`488 + 35 = 523`** | **`311 / 190 / 118`** | **`+1.127` / `+1.475`** *(total vademécum `~1.463` / `~1.999`)* |
| `wave_3_foundational_pk_pd` *(fuera de alcance)* | `17` (`0 / 2 / 15`) | 554 | `2 + 0 = 2` | `1 + 0 = 1` | `0 / 1 / 0` | Fuera de alcance (`+0` / `+0`) |
| **TOTAL GOODMAN 14ª ED.** | **`78` (`6 / 47 / 25`)** | **2.982** | **`299 + 37 = 336`** | **`489 + 35 = 524`** | **`311 / 191 / 118`** | **Nivel 1: `+518 / +729` · Nivel 2: `+1.127 / +1.475`** |

---

## 6. Backlog Priorizado en Tandas Ejecutables (`1 PR / Capítulo`)

### Reglas de Gobernanza Obligatorias por Tanda y por PR

1. **Cadencia `1 PR = 1 capítulo`** (o lote acotado explícitamente aprobado por Eduardo). Cada PR ingresa con `publication_status = 'pending_clinical_approval'` y nunca promueve filas a producción por su cuenta.
2. **Congelamiento exacto al abrir cada PR:** antes de extraer, listar los principios reales del capítulo en las páginas PDF de Goodman 14ª ed. y sustituir la estimación paramétrica por el conteo real verificado del capítulo.
3. **Cero datos inventados y puerta de dosis adulta intacta:** cada principio activo, dosis adulta, interacción, regla de contexto, RAM y alternativa terapéutica debe citar Goodman 14ª ed. (capítulo y página PDF) o etiqueta regulatoria oficial (openFDA `set_id` + fecha / ANVISA bula / ANMAT prospecto / EMA SmPC) cuando Goodman no provea cifra posológica adulta.
4. **Entregable completo por PR de capítulo:** actualización de `data/clinical-vademecum/tables/*.json`, auditoría `chapters/CH-XX.audit.json`, migración SQL idempotente en `pending_clinical_approval` y validación 100 % en GitHub Actions (`validate_vademecum.py`, migration replay, quality gates).
5. **Pausa obligatoria para el "sí" explícito de Eduardo:** ningún PR se mergea, ninguna migración se aplica en `qx` y ningún lote pasa a `approved_published` sin autorización expresa de Eduardo.

### Tanda 0 — Pre-requisito Inmediato (Carril `#1326` + Cierre de Brechas Selector Android)

| Orden | PR / Carril | Alcance exacto | Impacto clínico y operativo | Pausa de autorización |
| --- | --- | --- | --- | --- |
| `0A` | Carril `#1326` *(independiente)* | Auditar y preparar migración solo para los elegibles entre los `37` principios y `35` interacciones ya cargadas (máx. `28` principios / `31` interacciones evaluables; `9` principios / `4` int. excluidos). | Destraba alertas dormidas de alta severidad (incl. `Andexanet alfa`, `Vorapaxar`, `Sirolimús`, `Ribociclib`, `Eletriptán`, `Nisoldipino`, `Buspirona`) sin esperar nuevos capítulos. | Sí explícito de Eduardo por lote antes de aplicar/publicar en `qx`. |
| `0B` | Reconciliación `SELECT` en `qx` | Ejecutar la consulta solo-lectura de la Sección 2.2 para confirmar los `3` IDs exactos de `vademecum_chapters` en `approved_published`. | Cierra trazabilidad de `vademecum_chapters` antes de iniciar Tanda 1. | Solo lectura; sin escritura en `qx`. |

### Tanda 1 — Guardia Crítica P0: Alto Volumen Ambulatorio AR/BR y Riesgo Agudo (`8` PRs, `1 PR / capítulo`)

Prioriza capítulos de `wave_1_guardia_critical` con altísima prescripción diaria AR/BR, cierre de los primeros `2` principios faltantes en Android (`Bisoprolol`, `Betametasona`) y `3` capítulos breves (`22–26p`) de cierre rápido:

| # | Capítulo | Págs | Cargado (`D / I`) | Faltante est. central (`D / I`) | Dominios de guardia (`master_inventory.json`) y razón de prioridad |
| ---: | --- | ---: | :---: | :---: | --- |
| 1 | **`CH-51`** | 48p | `10 / 21` | `+29 / +34` | `metabolismo_guardia`, `insulinas_antidiabéticos_hipoglucemia_cetoacidosis` — riesgo vital agudo (hipoglucemia/cetoacidosis) y altísimo volumen AR/BR. |
| 2 | **`CH-14`** | 67p | `7 / 8` | `+47 / +68` | `guardia_cardiovascular_urgencias`, `adrenérgicos_vasopresores_betabloqueantes` — **cierra brecha verificada Android (`Bisoprolol`)** + vasopresores/betabloqueantes críticos. |
| 3 | **`CH-50`** | 38p | `4 / 8` | `+27 / +35` | `endocrino_guardia`, `corticoides_sistémicos_insuficiencia_suprarrenal` — **cierra brecha verificada Android (`Betametasona`)** y uso masivo en guardia. |
| 4 | **`CH-29`** | 54p | `5 / 14` | `+38 / +46` | `cardiorenal_guardia`, `diuréticos_electrolitos_triple_whammy` — alto riesgo de disionías, IRA y *triple whammy* con IECA/ARA2/AINEs ya completados. |
| 5 | **`CH-44`** | 50p | `9 / 14` | `+31 / +42` | `respiratorio_guardia`, `asma_epoc_broncodilatadores_corticoides_inhalados` — volumen masivo en consulta respiratoria y telemedicina. |
| 6 | **`CH-53`** | 25p | `8 / 17` | `+12 / +11` | `gastroenterología_guardia`, `ibp_antiácidos_gastroprotección_hda` — capítulo corto (`25p`), alto volumen ambulatorio y múltiples interacciones PK. |
| 7 | **`CH-59`** | 22p | `3 / 3` | `+15 / +22` | `infectología_guardia`, `aminoglucósidos_nefrotoxicidad_antisépticos_itu` — capítulo corto (`22p`), cierra espectro ITU/nefrotoxicidad junto a `CH-57`/`CH-58`. |
| 8 | **`CH-60`** | 26p | `6 / 9` | `+15 / +20` | `infectología_guardia`, `macrólidos_tetraciclinas_clindamicina_linezolid` — capítulo corto (`26p`), alto impacto en inhibición CYP3A4, QT y síndrome serotoninérgico. |

*Subtotal Tanda 1:* **`8` PRs** (`330` págs; estimación central `+214` principios / `+278` interacciones). **Pausa obligatoria de revisión y autorización de Eduardo al cierre de la tanda.**

### Tanda 2 — Guardia Crítica P1: SNC, Salud Mental, Dolor y Cardiología de Urgencia (`8` PRs, `1 PR / capítulo`)

Cierra los otros `2` principios faltantes en Android (`Escitalopram`, `Alprazolam`) y cubre los capítulos de mayor gravedad en toxicidad neurológica, depresión respiratoria, QT e inducción/inhibición enzimática:

| # | Capítulo | Págs | Cargado (`D / I`) | Faltante est. central (`D / I`) | Dominios de guardia (`master_inventory.json`) y razón de prioridad |
| ---: | --- | ---: | :---: | :---: | --- |
| 9 | **`CH-18`** | 22p | `9 / 6` | `+9 / +19` | `salud_mental_guardia`, `depresión_ansiedad_riesgo_serotoninérgico` — capítulo corto (`22p`), **cierra brecha verificada Android (`Escitalopram`)** y riesgo serotoninérgico. |
| 10 | **`CH-22`** | 29p | `5 / 3` | `+18 / +29` | `guardia_urgencias`, `hipnóticos_sedantes_benzodiacepinas` — capítulo corto (`29p`), **cierra brecha verificada Android (`Alprazolam`)** y sedación/etanol/opioides. |
| 11 | **`CH-20`** | 56p | `8 / 12` | `+37 / +51` | `neurología_guardia`, `epilepsia_anticonvulsivantes_inductores` — inductores/inhibidores enzimáticos fuertes y teratogenicidad. |
| 12 | **`CH-23`** | 56p | `6 / 8` | `+39 / +55` | `dolor_guardia`, `opioides_depresión_respiratoria_naloxona` — riesgo vital de depresión respiratoria e interacciones con benzodiacepinas/gabapentinoides/CYP. |
| 13 | **`CH-34`** | 49p | `3 / 12` | `+36 / +43` | `cardiovascular_guardia`, `antiarrítmicos_prolongación_qt_amiodarona` — estrecho margen terapéutico, prolongación QT y *torsades de pointes*. |
| 14 | **`CH-31`** | 35p | `6 / 5` | `+22 / +34` | `cardiovascular_guardia`, `cardiopatía_isquémica_nitratos_antianginosos` — nitratos, calcioantagonistas e interacciones contraindicadas con inhibidores PDE5. |
| 15 | **`CH-54`** | 57p | `5 / 5` | `+41 / +59` | `gastroenterología_guardia`, `antieméticos_procinéticos_antidiarreicos_qt` — antieméticos/procinéticos de altísimo uso en guardia con riesgo QT/extrapiramidal. |
| 16 | **`CH-19`** | 52p | `5 / 6` | `+37 / +53` | `salud_mental_guardia`, `psicosis_manía_litio_qt` — antipsicóticos, litio, prolongación QT y síndrome neuroléptico maligno. |

*Subtotal Tanda 2:* **`8` PRs** (`356` págs; estimación central `+239` principios / `+343` interacciones). **Pausa obligatoria de revisión y autorización de Eduardo al cierre de la tanda.**

### Tanda 3 — Cierre Integral del Nivel 1 (`Wave 1` restante + `APP-01` = `5` PRs, Prioridad P2)

| # | Capítulo | Págs | Cargado (`D / I`) | Faltante est. central (`D / I`) | Dominios (`master_inventory.json`) y objetivo del PR |
| ---: | --- | ---: | :---: | :---: | --- |
| 17 | **`CH-43`** | 36p | `6 / 2` | `+23 / +39` | `alergia_urgencias`, `antihistamínicos_anafilaxia_bradicinina` — antihistamínicos H1 de 1.ª/2.ª generación y manejo de angioedema/anafilaxia. |
| 18 | **`CH-32`** | 40p | `0 / 1` | `+11 / +19` | `cardiovascular_guardia`, `hipertensión_crisis_hipertensivas` — integrador HTA y crisis hipertensivas sin duplicar fármacos ya asignados a `CH-14/29/30/31`. |
| 19 | **`CH-33`** | 41p | `2 / 2` | `+10 / +20` | `cardiovascular_guardia`, `insuficiencia_cardiaca` — integrador IC y combinaciones neurohormonales/inotrópicos sin duplicar fármacos ya cubiertos. |
| 20 | **`CH-25`** | 29p | `2 / 2` | `+21 / +30` | `procedimientos_guardia`, `anestésicos_locales_toxicidad_sistémica` — toxicidad sistémica por anestésicos locales (LAST) y dosis máximas. |
| 21 | **`APP-01`** | 96p | `0 / 0` | `+0 / +0` *(PK ref)* | `referencia_cruzada_pk_interacciones` — enriquecimiento de parámetros PK (`pk_oral_bioavailability`, `pk_half_life`, `pk_protein_binding`, ajustes renales) en fármacos ya cargados. |

*Subtotal Tanda 3:* **`5` PRs** (`242` págs; estimación central `+65` principios / `+108` interacciones). **Al cerrar Tanda 3 se alcanza `100 %` del Nivel 1 (`27 / 27` unidades de `Wave 0 + Wave 1`).**

### Tanda 4 — Especialidades Ambulatorias de Alto Uso AR/BR (`Wave 2` P2 — `10` PRs, `1 PR / capítulo`)

Ejecutar solo tras aprobación expresa de Eduardo una vez cerrado el Nivel 1:

1. `CH-37` — Dislipidemias (`35p`, ya `9` D / `20` I)
2. `CH-47` — Fármacos tiroideos y antitiroideos (`36p`, ya `3` D / `11` I)
3. `CH-61` — Antimicóticos (`38p`, ya `7` D / `17` I — inhibidores potentes CYP3A4)
4. `CH-62` — Antivirales no retrovirales (`32p`, ya `3` D / `4` I)
5. `CH-48` — Estrógenos, progestágenos y aparato reproductor femenino (`59p`, ya `1` D / `0` I — anticoncepción e interacciones con inductores CYP)
6. `CH-49` — Andrógenos y aparato reproductor masculino (`20p`, ya `3` D / `2` I)
7. `CH-52` — Homeostasis de iones minerales y recambio óseo (`43p`, ya `1` D / `2` I)
8. `CH-15` — Serotonina y dopamina / migraña (`40p`, ya `1` D / `2` I)
9. `CH-45` — Fármacos hematopoyéticos, minerales y vitaminas (`43p`, ya `2` D / `2` I)
10. `CH-13` — Unión neuromuscular, relajantes musculares y espasmolíticos (`30p`, ya `3` D / `2` I)

### Tanda 5 — Especialidades de Alta Complejidad, Infectología Crónica/Regional y Nicho (`Wave 2` restante — `24` PRs)

Ejecutar bajo demanda clínica aprobada por Eduardo, en `3` sub-tandas:
- **5A — Infectología crónica y regional (`6` PRs):** `CH-65` (TB/micobacterias), `CH-64` (antirretrovirales VIH — gran carga CYP3A4), `CH-63` (hepatitis viral HBV/HCV), `CH-68` (helmintos), `CH-67` (protozoarios), `CH-66` (paludismo).
- **5B — Inmunología, EII, neurología especializada y tóxico-adicciones (`11` PRs):** `CH-39` (inmunodepresores — alto riesgo PK), `CH-55` (EII), `CH-21` (trastornos degenerativos SNC), `CH-11` (muscarínicos), `CH-12` (anticolinesterásicos), `CH-35` (HAP), `CH-24` (anestésicos generales), `CH-40` (inmunoglobulinas/vacunas), `CH-27` (etanol), `CH-28` (trastornos por consumo), `CH-26` (cannabinoides).
- **5C — Oncología, ocular, dermatología y toxicología ambiental (`7` PRs):** `CH-70` (citotóxicos/antimetabolitos), `CH-71` (inhibidores de cinasa — alto riesgo CYP3A4), `CH-73` (hormonoterapia oncológica), `CH-72` (anticuerpos/CAR-T), `CH-74` (ocular), `CH-75` (dermatológica), `CH-76` (toxicología ambiental).

---

## 7. Frentes Complementarios (No Mezclados en el Denominador Clínico Base)

Para evitar confusiones de alcance al medir progreso, estos dos frentes se miden por separado:

1. **Presentaciones comerciales AR y BR (`vademecum_presentations`):** hoy `171` filas `BR` (`45` principios, `pending_clinical_approval`) y `0` filas `AR`. Su hoja de ruta y denominador comercial están documentados en [farmalink-cobertura-marcas-ar.md](../integrations/farmalink-cobertura-marcas-ar.md) (Ref `#1125`).
2. **Preguntas frecuentes del paciente (`vademecum_patient_faq`):** hoy `80` filas (`10` principios, `pending_clinical_approval`). Su expansión sigue el volumen de principios publicados (`8` preguntas/fármaco).

---

## 8. Fuentes Verificadas en el Repositorio

- `data/clinical-vademecum/master_inventory.json` y `data/clinical-vademecum/MASTER_INVENTORY.md` (índice oficial de `78` unidades y `2.982` páginas PDF de Goodman & Gilman 14ª ed.).
- `data/clinical-vademecum/scripts/build_inventory.py` (definición canónica de las `4` oleadas `wave_0`–`wave_3` y dominios de guardia).
- `data/clinical-vademecum/tables/active_ingredients.json`, `interactions.json`, `families.json`, `patient_context_rules.json`, `adverse_reactions.json`, `therapeutic_alternatives.json`, `presentations.json`, `patient_faq.json`.
- `data/clinical-vademecum/chapters/PUBLICACION.audit.json`, `TOP181-USO-FRECUENTE.audit.json`, `FASE-A-TRIAGE-CLOSURE.audit.json`, `PR1-PK-ENGINE-UNLOCK.audit.json`.
- `data/clinical-vademecum/scripts/build_publicacion_migration.py`, `apply_pr1_pk_engine.py`, `pr1_pk_engine_data.py`.
- `supabase/migrations/20261202153500_create_clinical_vademecum_guardia.sql`, `20261206195000_seed_clinical_vademecum_and_dosing_guard.sql`, `20261210150000_vademecum_publicacion.sql`, `20261212120000_vademecum_fase_a_triage_and_review_closure.sql`, `20261212150000_vademecum_pk_engine_and_blockers.sql`, `20261213050000_vademecum_ethanol_metoprolol_interaction.sql`.
- `apps/web/src/components/doctors/medical/drug-selector-fuzzy.ts` (`WEB_DRUG_CATALOG`, `28` principios).
- `apps/android/app/src/main/java/com/autamedica/android/domain/model/ClinicalCatalogs.kt` (`COMMON_MEDICATIONS`, `30` ítems) y `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/prescriptions/DrugSelectorUiHelpers.kt` (`COMMON_DRUG_STEMS`, `62` stems extra).
- `docs/integrations/farmalink-cobertura-marcas-ar.md` (estado comercial AR y política de ingesta controlada).
- GitHub Issues `#1325`, `#1326` y PRs `#1024`, `#1027`, `#1029`, `#1041`.
