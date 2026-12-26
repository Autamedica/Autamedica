# Clasificación Segura del Ledger de Migraciones y Runbook Operativo (`#1052`)

- **Fecha:** 2026-12-26
- **Owner:** Ingeniería / Operaciones de Base de Datos AutaMedica
- **TTL / Revisión:** Vigente hasta que Eduardo apruebe o descarte los forward-fix propuestos en la Sección 4 y se re-ejecute `migration-ledger-readonly-audit.yml` (`verify_all=true`)
- **Issue de referencia:** `#1052` — *BD: ledger de migrações divergente do repositório (qx)*
- **Relacionadas (sin duplicar):** `#688` (paridad de schema staging), `#548` (staging incompleto), `#1051` (RPCs `anon`), `#1054` (backup y restore)
- **Antecedentes mergeados en `main`:**
  - PR `#1300` — Auditor 100 % solo-lectura (`scripts/db/audit_migration_ledger.py`, `.github/workflows/migration-ledger-readonly-audit.yml`, gate `--fail-on-divergence` en `.github/workflows/migration-replay-audit.yml`).
  - PR `#1302` (squash `9354fe2c018e9743fda14ad29857fb08f63a3b19`) — 3 migraciones forward-fix seguras aplicadas de forma aislada en producción `qx` (runs `51833752112`, `51833819696`, `51833907868`, `3/3` `success`, sin `db push --include-all`), verificadas objeto por objeto (`2/2`, `8/8` y `30/30`).

> [!IMPORTANT]
> **Alcance estrictamente documental — cero escrituras sobre producción ni staging.**
> Este documento clasifica de forma verificable las **13 migraciones históricas** reportadas con `MISSING_OBJECTS` en la auditoría solo-lectura `verify_all` (run `51834009161`, 2026-12-25) sobre `qxjjrpksmwwrmubhvjew`, y define el procedimiento operativo por ambiente (aplicar, reconciliar y rollback forward-fix).
> **No aplica ninguna migración, no ejecuta `supabase db push --include-all`, no modifica `supabase_migrations.schema_migrations` y no contiene PII ni secretos.**

---

## 1. Conteos Verificados por Ambiente (Sin PII ni Secretos)

### 1.1 Producción — `qxjjrpksmwwrmubhvjew`

Fuente verificada: GitHub Actions run `51834009161` (`Migration Ledger Read-Only Audit (#1052)`, job `Read-Only Ledger & Object Audit (production)`, artifact `migration-ledger-audit-production`, ejecutado el `2026-12-25T19:08:16Z` en modo `BEGIN TRANSACTION READ ONLY` con `verify_all=true`).

| Métrica | Valor verificado | Detalle / Observación |
| --- | ---: | --- |
| Archivos versionados en repo (`supabase/migrations/`) | **457** | `0` versiones duplicadas, `0` archivos malformados |
| Filas en ledger (`supabase_migrations.schema_migrations`) | **462** | Tabla física confirmada: `supabase_migrations.schema_migrations` |
| Coincidentes (`repo ∩ ledger`) | **394** | Última versión común: `20261225120200` |
| Solo en repo (`only_in_repo`) | **63** | `52` `VERIFIED_ALL_OBJECTS_PRESENT`, `10` `NO_DDL_OBJECTS_EXTRACTED`, `1` `MISSING_OBJECTS` (`20261109150000`, obsoleta) |
| Solo en ledger (`only_in_ledger`) | **68** | `3` entradas sept-2026 con `statement_count = 0` (`docs/security/migration-history-reconciliation-20261021.md`) + `65` hotfixes aplicados por MCP con timestamps distintos al archivo en repo (`20261027`–`20261205`) |
| En ledger común con `statement_count = 0` | **71** | `58` `VERIFIED_ALL_OBJECTS_PRESENT`, `13` `NO_DDL_OBJECTS_EXTRACTED`, **`0` `MISSING_OBJECTS`** |
| Bloqueo del ledger (`ledger_locked_down`) | **`True`** | `table_present = true`, `anon_any_priv = false`, `authenticated_any_priv = false` |
| Migraciones verificadas objeto por objeto (`verify_all`) | **457 / 457** | `354` `VERIFIED_ALL_OBJECTS_PRESENT`, `90` `NO_DDL_OBJECTS_EXTRACTED`, **`13` `MISSING_OBJECTS`** (`12` en ledger + `1` `only_in_repo`) |

### 1.2 Staging — `qqevyncgnanpmvauehys`

- **Estado de conteo en `verify_all`:** **NO DEMOSTRADO EN ESTE CORTE** (no se ejecutó `migration-ledger-readonly-audit.yml` contra `staging` en el run `51834009161`).
- **Referencia histórica documentada:** al corte `2026-11-28` (`docs/operations/STAGING_PHARMACY_DISPATCH_PARITY_RUNBOOK.md`, Ref `#688`), staging registraba `227` filas de ledger frente a `387` de producción (`175` comunes, `52` solo-staging, `212` solo-producción).
- **Acción obligatoria antes de intervenir staging:** disparar `migration-ledger-readonly-audit.yml` con `environment=staging` y `verify_all=true`, y seguir el runbook de `#688` sin ejecutar `supabase db push --include-all`.

### 1.3 Causa Raíz de la Divergencia del Ledger (`63 only_in_repo` / `68 only_in_ledger` / `71 statement_count = 0`)

1. **Desfase de timestamps entre `apply_migration` vía MCP y archivos commiteados en Git (`2026-10-26` a `2026-11-21`):** varias migraciones de seguridad y despacho se aplicaron en caliente en producción con el timestamp asignado por el servidor Supabase (p. ej. `20261111092753_harden_guest_pharmacy_and_wifi_leads`), mientras en `supabase/migrations/` se commiteó el mismo cambio con timestamp manual redondeado (p. ej. `20261111094000_harden_guest_pharmacy_and_wifi_leads.sql`). Por eso **62 de las 63** migraciones `only_in_repo` ya tienen el 100 % de sus objetos DDL activos en `qx` (`52` `VERIFIED_ALL_OBJECTS_PRESENT` + `10` `NO_DDL_OBJECTS_EXTRACTED`); la única `only_in_repo` con `MISSING_OBJECTS` es `20261109150000_jordan_generalist_only_dispatch.sql`, que es obsoleta y **no debe aplicarse**.
2. **Filas con `statement_count = 0` (`71` comunes):** el workflow aislado `.github/workflows/supabase-apply-migration.yml` ejecuta el archivo SQL por Management API y luego inserta `(version, name)` en `supabase_migrations.schema_migrations` sin poblar la columna `statements[]`. La auditoría objeto-por-objeto confirma que **0 de las 71** tienen objetos faltantes en `qx` (`58` verificadas al 100 % y `13` sin DDL extraíble como seeds/grants/alter constraints).
3. **Tres entradas históricas de septiembre 2026 sin archivo (`20260924210500`, `20260925010000`, `20260925020000`):** ya inventariadas en [migration-history-reconciliation-20261021.md](../security/migration-history-reconciliation-20261021.md). En particular, `20260925020000` (`allow_pharmacy_kiosk_and_patient_intake_rls`) reemplazó en producción las políticas de `20260921203000` y fue posteriormente reemplazada por `20261021234645_restrict_authenticated_kiosk_dispatch_pii_20261021.sql`.

---

## 2. Clasificación Segura de las 13 Migraciones Históricas con `MISSING_OBJECTS` (`run 51834009161`)

### 2.1 Resumen Ejecutivo (Denominador `13/13`)

| Categoría de clasificación | Cantidad | Versiones | Acción sobre `qx` producción |
| --- | ---: | --- | --- |
| **A. Falso positivo del parser + superseded (`CASCADE`)** | **2** | `20260222000000`, `20260416235904` | **NO aplicar / NO crear forward-fix** (objetos vivos o dropeados intencionalmente) |
| **B. Superseded por endurecimiento de seguridad — PROHIBIDO restaurar** | **5** | `20260323100000`, `20260402110000`, `20260402132000`, `20260415150000`, `20260921203000` | **PROHIBIDO restaurar** (reabriría huecos RLS/triggers cerrados y rompería contratos CI) |
| **C. Obsoleta / superseded funcional — NO aplicar** | **3** | `20260222224500`, `20260306173000`, `20261109150000` | **NO aplicar cruda** (`20261109150000` degradaría `match_dispatch_doctors`; `20260306173000` solo si producto decide reactivar `clinical-ai-orchestrator` con nueva migración endurecida) |
| **D. Mixta / Forward-fix opcional de baja prioridad (performance/dedupe)** | **2** | `20260318100000`, `20260419000000` | **NO aplicar cruda**; forward-fix opcional acotado solo a objetos no duplicados (ver Sección 4.2 y 4.3), sujeto a aprobación de Eduardo |
| **E. Forward-fix recomendado (P2 seguridad/inmutabilidad CEEDS)** | **1** | `20260525060000` | **Forward-fix propuesto** (ver Sección 4.1) para restaurar `trg_equipment_events_audit_immutable` en `public.equipment_events`; **NO creado ni aplicado** hasta aprobación explícita de Eduardo |
| **Total clasificado** | **13 / 13** | — | **0 migraciones aplicadas en este PR** |

### 2.2 Tabla Maestra de las 13 Migraciones Históricas

| # | Versión y archivo | En ledger (`qx`) | Presentes / Esperados (`verify_all`) | Objetos reportados faltantes | Clasificación | Decisión operativa |
| --- | --- | :---: | ---: | --- | --- | --- |
| 1 | `20260222000000_baseline_remote.sql` | Sí (`4083` stmts) | `163/405` (`8` sup.) | `242` (`222` con `"` huérfana + `20` índices de tablas dropeadas) | **A. Falso positivo parser + Superseded (`CASCADE`)** | **NO aplicar / NO forward-fix** |
| 2 | `20260222224500_auth_session_cleanup.sql` | Sí (`1` stmt) | `0/1` | `function:public.cleanup_duplicate_sessions` | **C. Superseded / Obsoleta** | **NO restaurar** |
| 3 | `20260306173000_create_clinical_ai_pipeline_core.sql` | Sí (`101` stmts) | `2/37` | `35` (`10` tablas, `17` índices, `8` triggers `clinical_ai_*`) | **C. Superseded / Dropped en `20260416235904`** | **NO aplicar cruda** (evaluación producto) |
| 4 | `20260318100000_mediagenda_foundation.sql` | Sí (`46` stmts) | `25/32` | `7` índices MediAgenda | **D. Superseded en `20260416235904` + Forward-fix opcional (6/7)** | **NO aplicar cruda**; forward-fix P3 opcional (6 índices) |
| 5 | `20260323100000_link_calls_appointments.sql` | Sí (`10` stmts) | `6/7` | `trigger:public.calls::trg_sync_call_to_appointment` | **B. Superseded por seguridad (contrato CI activo)** | **PROHIBIDO restaurar** |
| 6 | `20260402110000_resolve_security_advisor_warnings.sql` | Sí (`1` stmt) | `2/3` | `policy:public.audit_logs::audit_logs_insert_system` | **B. Superseded por seguridad (`#605`)** | **PROHIBIDO restaurar** |
| 7 | `20260402132000_consolidate_duplicate_policies.sql` | Sí (`1` stmt) | `6/7` | `policy:public.calls::calls_participants_all` | **B. Superseded por seguridad** | **PROHIBIDO restaurar** |
| 8 | `20260415150000_create_medical_audit_logs.sql` | Sí (`5` stmts) | `2/3` | `policy:public.audit_logs::Anyone authenticated can insert logs` | **B. Superseded por seguridad (`#605`)** | **PROHIBIDO restaurar** |
| 9 | `20260416235904_remote_schema.sql` | Sí (`353` stmts) | `4/8` | `4` (`deleted_at` en 3 tablas + `view:public."user_identifiers`) | **A. Falso positivo parser (objetos presentes en `qx`)** | **NO aplicar / NO forward-fix** |
| 10 | `20260419000000_growth_os_schema.sql` | Sí (`36` stmts) | `9/17` | `8` índices `idx_growth_*` | **D. Mixta: 6 ya existen con nombre autogenerado + 2 `UNIQUE` opcionales** | **NO aplicar cruda**; forward-fix P3 opcional (solo 2 `UNIQUE`) |
| 11 | `20260525060000_create_clinical_safety_rules_schema.sql` | Sí (`70` stmts) | `54/55` | `trigger:public.equipment_events::trg_equipment_events_audit_immutable` | **E. Forward-fix propuesto (P2 inmutabilidad CEEDS)** | **Forward-fix P2 propuesto** (requiere aprobación de Eduardo) |
| 12 | `20260921203000_pharmacy_dispatch_patient_ownership.sql` | Sí (`11` stmts) | `2/4` (`1` sup.) | `policy:public.pharmacy_dispatch_requests::pharmacy_dispatch_requests_select_confined`, `..._update_assigned_or_owner` | **B. Superseded por seguridad** | **PROHIBIDO restaurar** |
| 13 | `20261109150000_jordan_generalist_only_dispatch.sql` | **No** (`only_in_repo`) | `1/5` | `3` funciones `app_private.*jordan*` + trigger `zz_guard_jordan_general_service_assignment` | **C. Obsoleta / Superseded (PR `#1302`)** | **PROHIBIDO aplicar** |

---

### 2.3 Ficha Forense Individual (1 a 13)

#### 1. `20260222000000_baseline_remote.sql` — Falso positivo del parser + Superseded (`CASCADE`)
- **Evidencia en run `51834009161`:** `in_ledger=true`, `4083` statements, `163/405` presentes, `8` superseded, `242` reportados faltantes.
- **Desglose exacto de los `242`:**
  - **`222 / 242`** contienen comilla doble huérfana `"` en la clave emitida por el auditor (p. ej. `table:public."ai_user_faq`, `policy:public."anamnesis::patient_insert_anamnesis`, `trigger:public."anamnesis::"set_updated_at_on_anamnesis`, `view:public."v_db_health`). Son falsos positivos de los regex de `scripts/db/audit_migration_ledger.py` (ver Sección 3).
  - **`20 / 242`** son índices sin comillas, y **20/20** pertenecen exactamente a las **7 tablas huérfanas** eliminadas intencionalmente con `DROP TABLE IF EXISTS ... CASCADE` en `20260323220000_drop_orphaned_tables.sql`:
    - `public.medical_audit_log` (2): `idx_audit_log_patient_date`, `idx_audit_log_user_date`.
    - `public.consultation_rooms` (5): `idx_consultation_rooms_consultation`, `idx_consultation_rooms_created`, `idx_consultation_rooms_doctor`, `idx_consultation_rooms_patient`, `idx_consultation_rooms_status`.
    - `public.medical_cases` (4): `idx_medical_cases_age_range`, `idx_medical_cases_category`, `idx_medical_cases_gender`, `idx_medical_cases_published`.
    - `public.patient_risk_factors` (3): `idx_patient_risk_factors_patient`, `idx_patient_risk_factors_risk`, `idx_patient_risk_factors_severity`.
    - `public.screening_reminder_notifications` (3): `idx_reminders_patient`, `idx_reminders_patient_screening`, `idx_reminders_unread`.
    - `public.risk_factors` (1): `idx_risk_factors_category`.
    - `public.telemedicine_session_events` (2): `idx_session_events_session`, `idx_session_events_type`.
- **Veredicto:** **NO aplicar, NO crear forward-fix.** Cero objetos faltantes reales.

#### 2. `20260222224500_auth_session_cleanup.sql` — Superseded / Obsoleta
- **Evidencia:** `in_ledger=true`, falta `function:public.cleanup_duplicate_sessions` (`0/1`).
- **Traza de reemplazo:** eliminada explícitamente en `20260416235904_remote_schema.sql:561` (`drop function if exists "public"."cleanup_duplicate_sessions"();`). La higiene de sesiones pasó a `20260410090000_cleanup_stuck_sessions_cron.sql` (`1/1` presente) y `20261031195203_repair_native_session_cleanup_cron_20261031.sql` (`1/1` presente). El auditor no la clasificó como superseded por la comilla doble en `"public"."cleanup_duplicate_sessions"`.
- **Veredicto:** **Superseded / Obsoleta — NO restaurar.**

#### 3. `20260306173000_create_clinical_ai_pipeline_core.sql` — Superseded / Dropped en `20260416235904`
- **Evidencia:** `in_ledger=true`, `2/37` presentes, `35` faltantes (`10` tablas `public.clinical_ai_*`, `17` índices `idx_clinical_ai_*`, `8` triggers `trg_clinical_ai_*_updated_at`).
- **Traza de eliminación:** todos los `35` objetos fueron eliminados explícitamente en `20260416235904_remote_schema.sql` (triggers líneas 13–27, políticas líneas 29–45, índices líneas 621–653, tablas líneas 669–687, todos entrecomillados `"public"."clinical_ai_*"`).
- **Consumo en código:** solo el microservicio MVP independiente `apps/clinical-ai-orchestrator/src/supabase-store.ts` referencia estas tablas; no hay consumidores en `apps/web` ni en `apps/android`.
- **Veredicto:** **Superseded / Dropped — NO aplicar cruda.** Si Eduardo decide en el futuro activar `clinical-ai-orchestrator` en producción, deberá hacerse mediante una **nueva migración forward-fix** diseñada con los contratos RLS/grants vigentes (no reaplicando el archivo de marzo).

#### 4. `20260318100000_mediagenda_foundation.sql` — Superseded en `20260416235904` + Forward-fix opcional de performance
- **Evidencia:** `in_ledger=true`, `25/32` presentes (las 5 tablas MediAgenda, sus triggers y políticas están presentes); faltan `7` índices: `idx_availability_doctor_day`, `idx_history_appointment`, `idx_history_doctor_date`, `idx_history_patient_date`, `idx_overrides_doctor_date`, `idx_reminders_pending_schedule`, `idx_waitlist_doctor_waiting`.
- **Traza de eliminación:** los `7` índices fueron eliminados explícitamente en `20260416235904_remote_schema.sql` (líneas 619, 655–665, con identificadores entrecomillados `"public"."idx_*"`).
- **Prevención de duplicados:** `idx_history_appointment` (sobre `public.appointment_history(appointment_id)`) **ya fue reemplazado** por `idx_appointment_history_appointment_id` en `20260402123000_reduce_performance_lints.sql:12` (`10/10` presentes en `qx`). No debe duplicarse.
- **Veredicto:** **NO aplicar cruda.** Los `6` índices restantes son puramente de performance sobre tablas MediAgenda activas (sin impacto funcional ni de seguridad); se incluye propuesta opcional de baja prioridad en la Sección 4.3.

#### 5. `20260323100000_link_calls_appointments.sql` — Superseded por seguridad (PROHIBIDO restaurar)
- **Evidencia:** `in_ledger=true`, `6/7` presentes; falta `trigger:public.calls::trg_sync_call_to_appointment`.
- **Traza de seguridad y contrato CI:**
  - Eliminado explícitamente en `20260416235904_remote_schema.sql:9` (`drop trigger if exists "trg_sync_call_to_appointment" on "public"."calls";`).
  - Su ausencia está **exigida activamente por el contrato CI** `supabase/tests/appointment_actor_guard_contract.sql:27-33`:
    > `update_call_status accepts either participant. The old definer trigger completed clinical appointments on hangup and was removed in 20260416235904.`
    > `IF EXISTS (... tgrelid='public.calls'::regclass ... tgfoid=to_regprocedure('public.sync_call_to_appointment()')) THEN RAISE EXCEPTION 'Review actor authorization before restoring call-driven completion';`
  - Restaurar este trigger `SECURITY DEFINER` permitiría evadir `trg_appointment_actor_guard` (`20261222090000_limit_appointment_updates_by_actor.sql`).
- **Veredicto:** **PROHIBIDO restaurar.**

#### 6. `20260402110000_resolve_security_advisor_warnings.sql` — Superseded por seguridad (PROHIBIDO restaurar)
- **Evidencia:** `in_ledger=true`, `2/3` presentes; falta `policy:public.audit_logs::audit_logs_insert_system`.
- **Traza de seguridad:** política `INSERT` permisiva sobre `public.audit_logs` eliminada intencionalmente para impedir inserciones directas desde clientes autenticados en `20261031091920_restrict_audit_log_direct_inserts_20261031.sql:32` y reconciliada en `20261222030000_restrict_audit_logs_client_inserts.sql:16-20` (Ref `#605`). El auditor no vio el `DROP POLICY` porque se ejecuta dentro de un bloque `DO $...$`.
- **Veredicto:** **PROHIBIDO restaurar.**

#### 7. `20260402132000_consolidate_duplicate_policies.sql` — Superseded por seguridad (PROHIBIDO restaurar)
- **Evidencia:** `in_ledger=true`, `6/7` presentes; falta `policy:public.calls::calls_participants_all`.
- **Traza de seguridad:** política `FOR ALL` sobre `public.calls` eliminada intencionalmente en `20261101180139_harden_telemedicine_call_integrity.sql:94` (`DROP POLICY IF EXISTS calls_participants_all ON public.calls;`), donde se revocó `INSERT/UPDATE/DELETE/TRUNCATE` a `PUBLIC, anon, authenticated` y se reemplazó por `calls_participants_read` (`FOR SELECT TO authenticated`). El auditor no vio el `DROP POLICY` porque `DROP_POLICY_RE` requiere comillas dobles en el nombre de la política.
- **Veredicto:** **PROHIBIDO restaurar.**

#### 8. `20260415150000_create_medical_audit_logs.sql` — Superseded por seguridad (PROHIBIDO restaurar)
- **Evidencia:** `in_ledger=true`, `2/3` presentes; falta `policy:public.audit_logs::Anyone authenticated can insert logs`.
- **Traza de seguridad:** política `FOR INSERT TO authenticated WITH CHECK (true)` eliminada intencionalmente en `20261031091920_restrict_audit_log_direct_inserts_20261031.sql:31` y `20261222030000_restrict_audit_logs_client_inserts.sql:10` (dentro de bloques `DO $...$`).
- **Veredicto:** **PROHIBIDO restaurar.**

#### 9. `20260416235904_remote_schema.sql` — Falso positivo del parser (objetos presentes en `qx`)
- **Evidencia:** `in_ledger=true`, `353` statements, `4/8` presentes; los `4` reportados faltantes son `column:public.audit_logs."deleted_at`, `column:public.company_members."deleted_at`, `column:public.profiles."deleted_at` y `view:public."user_identifiers`.
- **Causa exacta:** `4/4` tienen una comilla doble huérfana `"` producida por el bug de frontera `\b` en `ALTER_ADD_COL_RE` y `CREATE_VIEW_RE` al parsear SQL generado por `pg_dump` (`alter table "public"."profiles" add column "deleted_at"`, `create or replace view "public"."user_identifiers"`). Además, `public.user_identifiers` fue verificada presente en `20260301200000` (`3/3`) y endurecida en `20261220120000` (`10/10`).
- **Veredicto:** **Falso positivo del parser — NO aplicar, NO crear forward-fix.**

#### 10. `20260419000000_growth_os_schema.sql` — Mixta (6 equivalentes con nombre autogenerado + 2 `UNIQUE` opcionales)
- **Evidencia:** `in_ledger=true`, `36` statements, `9/17` presentes (las `8` tablas `growth_os.*` y `growth_os.is_channel_enabled` están presentes); faltan `8` nombres de índice `idx_growth_*`.
- **Contraste con el esquema real de `qx` (`docs/database/schema.sql:10869-11053`):**
  - **6/8 índices YA EXISTEN en `qx` bajo nombre autogenerado por PostgreSQL** (el SQL original aplicado usó `CREATE INDEX ON ...` sin nombre explícito y el archivo en repo recibió luego nombres `idx_growth_*`):
    - `idx_growth_brand_voice_embedding` ↔ `brand_voice_examples_embedding_idx` (`ivfflat`, `vector_cosine_ops`, `lists='100'`)
    - `idx_growth_content_pieces_status_scheduled` ↔ `content_pieces_status_scheduled_at_idx` (`btree(status, scheduled_at)`)
    - `idx_growth_content_pieces_target_channels` ↔ `content_pieces_target_channels_idx` (`gin(target_channels)`)
    - `idx_growth_geo_citations_llm_sampled` ↔ `geo_citations_llm_sampled_at_idx` (`btree(llm, sampled_at DESC)`)
    - `idx_growth_publish_log_channel_published` ↔ `publish_log_channel_published_at_idx` (`btree(channel, published_at DESC)`)
    - `idx_growth_publish_log_content_piece` ↔ `publish_log_content_piece_id_idx` (`btree(content_piece_id)`)
    Crear estos 6 nombres introduciría **6 índices duplicados exactos** innecesarios.
  - **2/8 índices `UNIQUE` de deduplicación de seeds** (`idx_growth_claims_patterns_pattern` en `growth_os.medical_claims_patterns(pattern)` e `idx_growth_brand_voice_seed_key` en `growth_os.brand_voice_examples(channel, language, md5(content))`) no aparecen bajo nombre autogenerado en `docs/database/schema.sql`.
- **Veredicto:** **NO aplicar cruda.** No duplicar los 6 índices existentes; se documenta forward-fix opcional de baja prioridad solo para los 2 índices `UNIQUE` en la Sección 4.2 (previo `SELECT` de 0 duplicados en `qx`).

#### 11. `20260525060000_create_clinical_safety_rules_schema.sql` — Forward-fix propuesto (P2 seguridad/inmutabilidad CEEDS)
- **Evidencia:** `in_ledger=true`, `70` statements, `54/55` presentes; falta únicamente `trigger:public.equipment_events::trg_equipment_events_audit_immutable`.
- **Contraste verificado:**
  - La tabla `public.equipment_events`, la función `public.prevent_safety_audit_mutation()`, y los otros **4 triggers hermanos de inmutabilidad CEEDS** (`trg_clinical_incident_events_audit_immutable`, `trg_clinical_rule_executions_immutable`, `trg_clinical_rule_overrides_immutable`, `trg_clinical_rule_audit_events_immutable`) están presentes en `qx` (confirmado también en `docs/database/schema.sql:12449-12461`).
  - `public.equipment_events` es consumida activamente por `apps/web/src/lib/clinical-safety/repos/equipment-safety.repo.ts` y declarada append-only en el diseño CEEDS (`HL7 FHIR: AuditEvent`).
  - Ninguna migración posterior eliminó intencionalmente este trigger.
- **Veredicto:** **Único objeto real de seguridad/auditoría faltante entre las 13 históricas.** Se propone forward-fix idempotente y aislado en la Sección 4.1 (**NO creado ni aplicado** hasta aprobación explícita de Eduardo).

#### 12. `20260921203000_pharmacy_dispatch_patient_ownership.sql` — Superseded por seguridad (PROHIBIDO restaurar)
- **Evidencia:** `in_ledger=true`, `11` statements, `2/4` presentes (`requested_by_user_id` y su índice), `1` superseded (`pharmacy_dispatch_requests_insert_owner`); faltan `policy:public.pharmacy_dispatch_requests::pharmacy_dispatch_requests_select_confined` y `policy:public.pharmacy_dispatch_requests::pharmacy_dispatch_requests_update_assigned_or_owner`.
- **Traza de reemplazo:** fueron reemplazadas primero en producción por la entrada solo-en-ledger `20260925020000` (`allow_pharmacy_kiosk_and_patient_intake_rls`) y luego sustituidas definitivamente por el modelo confinado vigente:
  - `20261021234645_restrict_authenticated_kiosk_dispatch_pii_20261021.sql` (`pharmacy_dispatch_requests_select_scoped`, `pharmacy_dispatch_requests_update_scoped`, más revocación de `UPDATE` de columnas clínicas sensibles — `2/2` presentes).
  - `20261105060000_guard_clinical_dispatch_offers.sql` (`pharmacy_dispatch_requests_select_scoped` endurecida — `3/3` presentes).
  - `20261218181000_patient_care_country_switch.sql` (`patient_market_dispatch` `AS RESTRICTIVE` — `17/17` presentes).
- **Veredicto:** **PROHIBIDO restaurar** (reabriría políticas antiguas incompatibles con el confinamiento actual de PHI).

#### 13. `20261109150000_jordan_generalist_only_dispatch.sql` — Obsoleta / Superseded (PROHIBIDO aplicar)
- **Evidencia:** **`in_ledger=false`** (`only_in_repo`), `1/5` presente (solo `public.match_dispatch_doctors`, en versión posterior); faltan `app_private.guard_jordan_general_service_assignment`, `app_private.is_jordan_br_eligible_doctor`, `app_private.match_jordan_br_general_requests` y `trigger:public.pharmacy_dispatch_requests::zz_guard_jordan_general_service_assignment`.
- **Riesgo de regresión crítica:** ya clasificada como obsoleta en PR `#1302`. Aplicarla cruda sobrescribiría `public.match_dispatch_doctors(uuid)` con una implementación histórica (tarifas hardcodeadas `40.00 / 69.90 / 159.90 / 179.90` y ventana fija de heartbeat `90 seconds`), destruyendo migraciones posteriores activas en `qx`:
  - `20261114065959` / `20261114070050` (despachador en `app_private`),
  - `20261115110000` / `20261115140000` (pricing dinámico por país y separación de cotizaciones),
  - `20261117203000` / `20261128170000` / `20261212193000` / `20261219170000` (presencia unificada y guardas de heartbeat),
  - `20261224160000` (escalera de despacho fondeado).
- **Veredicto:** **Obsoleta — PROHIBIDO aplicar y NO generar forward-fix.**

---

## 3. Limitaciones Identificadas del Parser (`scripts/db/audit_migration_ledger.py`)

El diagnóstico forense anterior identificó cuatro limitaciones deterministas en el parser estático de `scripts/db/audit_migration_ledger.py` que explican por qué `10` de las `13` migraciones aparecieron como `MISSING_OBJECTS` sin tener pérdida real de esquema:

1. **Regex con frontera `\b` tras comilla opcional `\"?`:** en `CREATE_TABLE_RE`, `ALTER_ADD_COL_RE`, `CREATE_VIEW_RE`, `CREATE_POLICY_RE`, `CREATE_TRIGGER_RE` y `DROP_*_RE`, `\b` no puede coincidir después de `"` (carácter no alfanumérico); el motor retrocede y omite la comilla de cierre, por lo que `_unquote()` recibe `'"tabla'` y conserva la comilla inicial. Afecta a `20260222000000` (`222` falsos positivos), `20260416235904` (`4/4` falsos positivos) y oculta los `DROP` entrecomillados de `20260416235904` sobre `20260222224500`, `20260306173000`, `20260318100000` y `20260323100000`.
2. **`DROP POLICY` dentro de bloques `DO $...$`:** `strip_sql_comments_and_dollar_bodies()` reemplaza cuerpos dollar-quoted por `''`, omitiendo los `DROP POLICY` de `20261031091920` y `20261222030000` sobre `public.audit_logs` (`20260402110000` y `20260415150000`).
3. **`DROP_POLICY_RE` exige comillas dobles en el nombre de política:** no reconoce `DROP POLICY IF EXISTS calls_participants_all ON public.calls;` sin comillas en `20261101180139` (`20260402132000`).
4. **`DROP TABLE ... CASCADE` no propaga `superseded` a índices dependientes:** los `20` índices de las 7 tablas dropeadas en `20260323220000` siguen figurando como esperados en `20260222000000`.

> Estas mejoras del parser quedan documentadas como **follow-up técnico opcional** en un PR de código separado si Eduardo desea reducir el ruido de `verify_all` de `13` a `<= 3`; no se modifica código en este PR documental.

---

## 4. Propuestas de Forward-Fix (Referencia — NO Creadas ni Aplicadas Sin Aprobación de Eduardo)

> [!WARNING]
> **Ningún bloque SQL de esta sección está creado en `supabase/migrations/` ni aplicado en ningún ambiente.** Toda ejecución requiere: (1) aprobación explícita de Eduardo, (2) PR dedicado validado en CI por `migration-replay-audit.yml`, y (3) aplicación aislada mediante `.github/workflows/supabase-apply-migration.yml` (nunca `db push --include-all`).

### 4.1 Propuesta 1 (P2 — Recomendada): Inmutabilidad CEEDS en `public.equipment_events` (origen `20260525060000`)

- **Objetivo:** restaurar el único objeto de seguridad/auditoría genuinamente ausente (`trg_equipment_events_audit_immutable`), alineando `public.equipment_events` con los 4 triggers hermanos ya vivos en `qx`.
- **Riesgo de regresión:** mínimo (solo impide `UPDATE`/`DELETE` sobre un log append-only; no altera `INSERT`, `SELECT`, RLS ni `prevent_safety_audit_mutation()`).
- **Verificación previa obligatoria en `qx` (solo lectura):** confirmar que `public.equipment_events` y `public.prevent_safety_audit_mutation()` existen y que ningún job/endpoint ejecuta `UPDATE`/`DELETE` sobre `equipment_events`.
- **SQL forward-fix propuesto (nueva migración futura `YYYYMMDDHHMMSS_restore_equipment_events_audit_immutable_trigger.sql`):**

```sql
-- Forward-fix propuesto (Ref #1052, origen 20260525060000):
-- Restaura únicamente el trigger append-only faltante en public.equipment_events.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DROP TRIGGER IF EXISTS trg_equipment_events_audit_immutable ON public.equipment_events;
CREATE TRIGGER trg_equipment_events_audit_immutable
  BEFORE UPDATE OR DELETE ON public.equipment_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_safety_audit_mutation();

COMMIT;
```

### 4.2 Propuesta 2 (P3 — Opcional): Solo los 2 índices `UNIQUE` faltantes en `growth_os` (origen `20260419000000`)

- **Objetivo:** asegurar unicidad de patrones/seeds en `growth_os.medical_claims_patterns` y `growth_os.brand_voice_examples` **sin duplicar** los 6 índices que ya existen con nombre autogenerado en `qx`.
- **Prerrequisito obligatorio solo-lectura en `qx`:** verificar `0` duplicados antes de crear índices `UNIQUE`:
  - `SELECT pattern, count(*) FROM growth_os.medical_claims_patterns GROUP BY 1 HAVING count(*) > 1;`
  - `SELECT channel, language, md5(content), count(*) FROM growth_os.brand_voice_examples GROUP BY 1, 2, 3 HAVING count(*) > 1;`
- **SQL forward-fix propuesto (si Eduardo aprueba):**

```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_growth_claims_patterns_pattern
  ON growth_os.medical_claims_patterns (pattern);

CREATE UNIQUE INDEX IF NOT EXISTS idx_growth_brand_voice_seed_key
  ON growth_os.brand_voice_examples (channel, language, md5(content));
```

### 4.3 Propuesta 3 (P3 — Opcional): Solo los 6 índices MediAgenda no duplicados (origen `20260318100000`)

- **Objetivo:** restaurar índices de consulta en tablas MediAgenda activas, excluyendo explícitamente `idx_history_appointment` (ya cubierto por `idx_appointment_history_appointment_id` de `20260402123000`).
- **Índices contemplados (solo si Eduardo aprueba por necesidad de rendimiento):**
  1. `idx_availability_doctor_day` en `public.doctor_availability (doctor_id, day_of_week) WHERE is_active = true`
  2. `idx_overrides_doctor_date` en `public.doctor_availability_overrides (doctor_id, override_date)`
  3. `idx_waitlist_doctor_waiting` en `public.appointment_waitlist (doctor_id, priority DESC, created_at ASC) WHERE status = 'waiting'`
  4. `idx_reminders_pending_schedule` en `public.appointment_reminders (scheduled_for) WHERE status = 'pending'`
  5. `idx_history_patient_date` en `public.appointment_history (patient_id, created_at DESC)`
  6. `idx_history_doctor_date` en `public.appointment_history (doctor_id, created_at DESC)`

---

## 5. Runbook Operativo por Ambiente (Aplicar, Reconciliar y Rollback Forward-Fix)

### 5.1 Reglas Inquebrantables de Gobernanza

1. **Nunca editar retroactivamente** una migración ya aplicada en ningún ambiente (preservar inmutabilidad y checksums).
2. **Nunca ejecutar `supabase db push --include-all`** contra `staging` (`qqevyncgnanpmvauehys`) ni `production` (`qxjjrpksmwwrmubhvjew`).
3. **Nunca borrar filas** de `supabase_migrations.schema_migrations` ni hacer backfill de ledger sin evidencia objeto-por-objeto y PR revisado/aprobado por Eduardo.
4. **Nombres estrictamente monotónicos:** `YYYYMMDDHHMMSS_<snake_case_ascii>.sql`, idempotentes (`IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP ... IF EXISTS` solo sobre el objeto acotado) y con `GRANT`/`REVOKE`/`RLS` explícitos.
5. **Aislamiento del ledger:** `supabase_migrations.schema_migrations` debe mantener `0` privilegios para `anon`, `authenticated` y `PUBLIC` (`ledger_locked_down = True`).

### 5.2 Ambiente 1 — CI Descartable (Automático en cada PR)

- **Workflow:** `.github/workflows/migration-replay-audit.yml` + `.github/workflows/migration-ledger-readonly-audit.yml` (unit tests).
- **Qué valida:**
  1. Replay secuencial limpio de las `457+` migraciones en PostgreSQL efímero.
  2. Ejecución de `scripts/db/audit_migration_ledger.py --local-psql --fail-on-divergence` (falla ante cualquier archivo sin ledger, fila sin archivo, versión duplicada, nombre malformado o ledger desbloqueado).
  3. Contratos SQL de seguridad (`supabase/tests/appointment_actor_guard_contract.sql`, `anonymous_rpc_contract.sql`, `rls_core_tables.sql`, entre otros).
- **Criterio de paso:** 100 % verde en GitHub Actions (nunca validación por build/test local).

### 5.3 Ambiente 2 — Staging (`qqevyncgnanpmvauehys`)

1. **Auditoría previa solo-lectura:** ejecutar `.github/workflows/migration-ledger-readonly-audit.yml` con `environment=staging` y `verify_all=true`; guardar el artifact JSON/Markdown y registrar conteos reales.
2. **Selección segura:** comparar contra `docs/operations/STAGING_PHARMACY_DISPATCH_PARITY_RUNBOOK.md` (`#688`) y contra esta clasificación; excluir explícitamente `20261109150000` y cualquier migración marcada `PROHIBIDO restaurar`.
3. **Aplicación aislada (solo con aprobación explícita de Eduardo):** aplicar un archivo a la vez vía `.github/workflows/supabase-apply-migration.yml` (`target_env=staging`, `migration_file=supabase/migrations/<archivo>.sql`).
4. **Re-auditoría posterior solo-lectura:** volver a correr `migration-ledger-readonly-audit.yml` (`environment=staging`, `verify_all=true`) y confirmar objetos presentes + `ledger_locked_down = True`.

### 5.4 Ambiente 3 — Producción (`qxjjrpksmwwrmubhvjew`)

1. **Pre-check solo-lectura:** ejecutar `migration-ledger-readonly-audit.yml` (`environment=production`, `verify_all=true`, restringido a rama `main` y actor `ecucondorSA`) para fotografiar línea base sin PII.
2. **Aprobación y PR mergeado en `main`:** la migración forward-fix debe haber pasado CI completo (`migration-replay-audit.yml`) y estar mergeada en `main` con autorización explícita de Eduardo.
3. **Aplicación aislada:** ejecutar `.github/workflows/supabase-apply-migration.yml` con `target_env=production` y el path exacto del archivo forward-fix (un archivo por run, patrón ya validado en runs `51833752112`, `51833819696`, `51833907868`).
4. **Verificación post-deploy solo-lectura:** ejecutar `migration-ledger-readonly-audit.yml` (`environment=production`, `verify_all=true`) y comprobar:
   - La nueva versión aparece en `schema_migrations` (`last_common_version` actualizada).
   - Veredicto `VERIFIED_ALL_OBJECTS_PRESENT` (`N/N`) en la migración aplicada.
   - `ledger_locked_down = True` (`anon_any_priv = false`, `authenticated_any_priv = false`).
   - Cero regresiones nuevas en `migrations_with_missing_objects`.

### 5.5 Procedimiento de Rollback Forward-Fix (Todos los Ambientes)

1. **Nunca revertir** editando el archivo original ni borrando su fila de `supabase_migrations.schema_migrations`.
2. **Crear nueva migración** con timestamp monotónico posterior (`YYYYMMDDHHMMSS_revert_<cambio>.sql`) que deshaga exactamente el DDL/ACL introducido (p. ej. `DROP TRIGGER IF EXISTS ...`, restauración explícita de la definición previa de la función/política tomada desde Git, y restauración de `REVOKE`/`GRANT`).
3. **Validar en CI descartable:** abrir PR y esperar verde en `migration-replay-audit.yml` + tests de contrato.
4. **Aplicar aislada tras aprobación de Eduardo:** ejecutar `supabase-apply-migration.yml` en `staging` (si aplica) y luego `production`, seguido de `migration-ledger-readonly-audit.yml` (`verify_all=true`).

---

## 6. Estado Honesto de Criterios de Aceptación de `#1052`

| Criterio de aceptación en `#1052` | Estado real | Evidencia verificable / Brecha exacta |
| --- | --- | --- |
| 1. Relatório `qx` por ambiente lista contagens e divergências nomeadas (versão/nome apenas, sin PII/secretos) | **Cumplido en `production` (`qx`); pendiente de ejecución solo-lectura en `staging`** | Run `51834009161` (`audit-production.json` / `audit-production.md`, Sección 1.1) + clasificación `13/13` en Sección 2. Para `staging`, el workflow soporta `environment=staging` pero no se disparó en este PR. |
| 2. CI falha ao introduzir arquivo sem ledger correspondente em ambiente de teste, e vice-versa | **Cumplido** | PR `#1300`: `scripts/db/test_audit_migration_ledger.py` + `audit_migration_ledger.py --local-psql --fail-on-divergence` integrado en `.github/workflows/migration-replay-audit.yml`. |
| 3. Aplicar a fila pendente em staging limpo reproduz schema esperado (tabelas/colunas/policies/grants) | **Cumplido en CI descartable; pendiente de ejecución autorizada en staging (`#688`)** | Replay limpio verificado en `migration-replay-audit.yml` (`457` migraciones). La nivelación del proyecto staging real `qqevyncgnanpmvauehys` depende de autorización explícita de Eduardo bajo `#688` (`docs/operations/STAGING_PHARMACY_DISPATCH_PARITY_RUNBOOK.md`). |
| 4. Nenhuma migração aplicada foi editada retroativamente (checksum confere) | **Cumplido** | PR `#1302` y este PR preservan intactos los `457` archivos históricos; todas las correcciones son forward-fix nuevos o documentales. |
| 5. `anon`/`authenticated` não leem o ledger | **Cumplido y verificado en `qx`** | Run `51834009161`: `ledger_locked_down = true` (`anon_any_priv = false`, `authenticated_any_priv = false`). |
