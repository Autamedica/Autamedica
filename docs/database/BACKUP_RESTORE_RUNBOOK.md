# Runbook Operativo de Backup, Retención y Restore (BD + Storage + Config)

**Issue de referencia:** `#1054` — *Backup/restore: rotina, retenção e teste de restauração do BD e storage*  
**Última actualización:** 2026-12-25  
**Owner:** Ingeniería / Operaciones AutaMedica  
**Relacionadas (sin duplicar ni absorber alcance):**
- `#1052` — Ledger de migraciones (`supabase_migrations.schema_migrations` vs repo): este flujo **NO duplica** `#1052`; únicamente lo consume como verificación de solo lectura post-restore (`scripts/db/verify_post_restore.py`).
- `#1051` — Restricción de RPCs anónimas: este flujo consume la allowlist canónica de 4 firmas (`scripts/db/anon_rpc_allowlist.json`) como verificación post-restore.
- `#663` — Restauración del respaldo cifrado específico `#38` con clave privada bajo custodia independiente.
- `#600` — Release gate Nivel 4 (evidencia clínica, backups, recuperación y operación sostenida).

> [!IMPORTANT]
> **Estado verificado (sin supuestos):**
> - La automatización diaria cifrada en `.github/workflows/scheduled-backup-and-retention.yml` (incorporada en PRs `#1182`, `#1192`, `#1196`) ejecuta backups cifrados BD + Storage hacia Cloudflare R2 privado y monitoreo de frescura RPO cada 6 h en `main`.
> - El respaldo cifrado `#38` de noviembre de 2026 y su restauración offline BD + replay sintético de bytes Storage fueron probados una vez ([NIVEL4_ESTADO_VERIFICADO_2026-11-04.md](NIVEL4_ESTADO_VERIFICADO_2026-11-04.md)).
> - **NO está acreditado aún** un ensayo integral cronometrado en producción (`BD → Storage real con políticas clínicas → Config/Secretos desde cofre → smoke de app`) ni la recuperación probada desde custodio independiente de la clave privada GPG, ni la aplicación en producción de `20261220100000_ops_backup_runs_ledger.sql`, ni PITR nativo de Supabase.
> - Toda cifra de RPO/RTO en este documento constituye una **PROPUESTA / META OBJETIVO**, nunca un hecho medido ni un compromiso con costo aprobado sin autorización explícita de Eduardo.

---

## 0. Auditoría de Superficies (Antes vs Después — Denominador `X/8`)

Inventario auditable sobre el total de **8 superficies** requeridas por `#1054` (`BD schema`, `BD datos`, `BD RLS/grants`, `BD funciones/RPC`, `BD ledger migraciones`, `Storage metadatos`, `Storage objetos`, `Configuración no secreta`):

| # | Superficie | Antes (en `main` `044044a4f`) | Después (con PR `#1054`) | Mecanismo verificable |
| --- | --- | --- | --- | --- |
| 1 | **BD: schema** (tablas, tipos, extensiones, triggers, constraints) | **Cubierta** en backup cifrado y replay CI | **Cubierta** | `production_recovery_drill.py`, `restore_retained_bundle.py`, `isolated_restore_smoke.py` |
| 2 | **BD: datos** (filas, fingerprints MD5, conteos agregados, FKs) | **Parcial** (drill verificaba fingerprints; `verify_post_restore.py --expected-manifest` no corría en harness E2E) | **Cubierta** | `verify_post_restore.py --expected-manifest` integrado en `isolated_restore_smoke.py` |
| 3 | **BD: RLS / grants** (RLS en `public`, bloqueo `app_private` y `ops_backup_runs`, 0 grants `anon` indebidos) | **Parcial** (`migration-replay-audit.yml` no pasaba `--require-all-public-rls` ni chequeaba tablas protegidas `anon`) | **Cubierta** | `verify_post_restore.py` con `--require-all-public-rls`, chequeo `anon_protected_table_privileges` y `ops_backup_runs_locked_down` |
| 4 | **BD: funciones / RPC** (sin `PUBLIC`/`anon` fuera de allowlist) | **Parcial** (`pg_get_function_identity_arguments` incluía nombres de parámetro impidiendo match exacto con denylist/allowlist; sin `PUBLIC` check ni allowlist en CI) | **Cubierta** | Fix `oidvectortypes(p.proargtypes)`, chequeo `public_executable_functions` y `scripts/db/anon_rpc_allowlist.json` en `migration-replay-audit.yml` e `isolated_restore_smoke.py` |
| 5 | **BD: ledger migraciones (`#1052`)** (`supabase_migrations.schema_migrations` vs repo + aislamiento) | **Parcial** (verificado en replay simple; sin chequeo `ledger_locked_down` ni verificado en roundtrip cifrado backup→destroy→restore) | **Cubierta** (consumidor `#1052`) | `verify_post_restore.py` valida paridad 1:1 + `ledger_locked_down` (0 privilegios `anon`/`authenticated`) dentro de `isolated_restore_smoke.py` |
| 6 | **Storage: metadatos** (`storage.buckets`, `storage.objects`, RLS, 0 huérfanos) | **Parcial** (verificación DB-side sin cruce con inventario de binarios capturados) | **Cubierta** | `verify_post_restore.py` valida buckets, RLS, 0 huérfanos, `size`/`eTag` y cruce contra `storage_files` |
| 7 | **Storage: objetos (bytes)** (captura cifrada, SHA-256, reconciliación objetos × metadatos) | **Cubierta** en bytes/API sintético (`retained_recovery_bundle.py`, `test_retained_storage_api.py`), desconectada de `verify_post_restore.py` | **Cubierta** | `isolated_restore_smoke.py` + `verify_post_restore.py --storage-bundle-manifest` reconcilian objetos binarios × metadatos DB sin emitir nombres ni PII |
| 8 | **Configuración no secreta** (`supabase/config.toml`, `verify_jwt`, catálogo de nombres de secretos en cofre) | **No cubierta** en automatización (solo documentación en prosa) | **Cubierta** | `scripts/db/config_manifest.py` (`capture`/`verify` + escáner fail-closed anti-secretos) en `isolated_restore_smoke.py` y CI |

**Resumen del denominador:**
- **Antes (`main` `044044a4f`):** **2/8** superficies completamente cubiertas en automatización + verificación aislada (**5/8** parciales, **1/8** faltante; **0/8** acreditadas como restore integral en producción).
- **Después (este PR):** **8/8** superficies cubiertas en código, runbook, automatización y harness sintético aislado en GitHub Actions (**0/8** acreditadas todavía con restore real de producción + clave escrow independiente; ver Sección 1.1 Gates de Eduardo).

---

## 1. Propuesta de RPO / RTO, Retención y Costos (Para Aprobación Explícita de Eduardo)

> [!WARNING]
> **Decisión explícita requerida de Eduardo:** Ninguna opción que implique costo adicional, cambio de proveedor, activación de PITR o cambio de switches en producción está activada ni autorizada por este PR.

### 1.1 Opciones de RPO / RTO y Costo Estimado

| Opción | RPO Propuesto | RTO Propuesto | Mecanismo | Impacto de Costo | Estado |
| --- | --- | --- | --- | --- | --- |
| **Opción A — Base (Recomendada inicial)** | `<= 24 horas` (ventana de alerta: `26 h`) | `<= 4 horas` (plataforma completa) | Backup lógico cifrado diario (BD + Storage) a Cloudflare R2 privado + retención GFS `7d / 4w / 12m` + monitor RPO cada 6 h. | **Bajo / marginal** (almacenamiento R2 privado por GB retenido; sin costo de egresos R2). Requiere confirmación de Eduardo del volumen mensual estimado en R2. | Propuesta base (rutina existente en `main`; ensayo integral real pendiente de gate) |
| **Opción B — PITR Nativo Supabase (Opcional)** | `<= 5–15 minutos` | `<= 1 hora` (BD) | Habilitar Point-in-Time Recovery (PITR) nativo en Supabase para `qxjjrpksmwwrmubhvjew`. | **Implica costo mensual adicional** (add-on PITR de Supabase Pro/Team). | **NO ACTIVADA** — requiere aprobación explícita de costo de Eduardo |
| **Opción C — Inmutabilidad WORM / Object Lock R2 (Opcional)** | Igual a Opción A/B | Igual a Opción A/B | Habilitar políticas de retención/Object Lock en bucket R2 privado + separación de credenciales append-only vs prune. | **Sin costo adicional directo de licencia** (puede retener GB hasta vencer la ventana lock). | **PENDIENTE** — requiere aprobación operativa de Eduardo |

### 1.2 Gates de Aprobación Explícita de Eduardo (Sí Separado Requerido)

1. **Merge de este PR** hacia `main`.
2. **Activar `schedule:`** en `.github/workflows/isolated-restore-drill.yml` (queda `workflow_dispatch` / PR sintético y **sin schedule por defecto**).
3. **Primer ensayo real de backup/restore integral** en entorno aislado persistente (con clave privada GPG desde custodio independiente y sin tocar producción).
4. **Aplicación en producción de la migración** `supabase/migrations/20261220100000_ops_backup_runs_ledger.sql` (`app_private.ops_backup_runs`) y sincronización desde CI.
5. **Aprobación de costos** (presupuesto de retención R2 / activación opcional de PITR Supabase / Object Lock).

### 1.3 Parámetros Técnicos y Controles Implementados

| Parámetro | Meta Objetivo (Propuesta) | Mecanismo / Implementación |
| --- | --- | --- |
| **RPO objetivo** | `<= 24 horas` (alerta: `26 h`) | `.github/workflows/scheduled-backup-and-retention.yml` (`15 3 * * *` UTC) + monitor cada 6 h (`0 */6 * * *`) + `scripts/db/backup_retention.py check-alert`. |
| **RTO objetivo** | `<= 4 horas` (plataforma completa) | Restore ordenado `BD → Storage → Config → Verificaciones` sobre entorno aislado/nuevo. *(Los `8.85 s` de restore BD-only y `641.86 s` de drill BD-only del 2026-11-02 no representan el RTO completo con Storage + Config + Secretos).* |
| **Retención — Diario / Semanal / Mensual** | `7` diarios / `4` semanas / `12` meses | `scripts/db/backup_retention.py` (`BACKUP_KEEP_DAILY=7`, `BACKUP_KEEP_WEEKLY=4`, `BACKUP_KEEP_MONTHLY=12`). |
| **Protección último válido** | **Inviolable** | `scripts/db/backup_retention.py` y trigger DB `app_private.guard_ops_backup_runs_mutation()` **prohíben borrar o expirar el último backup válido** por entorno, sin importar su antigüedad. |
| **Registro de backups** | Trazabilidad completa sin secretos/PII | `app_private.ops_backup_runs` + índice JSON (`backup_retention.py`): `id`, `environment`, `backup_tier`, `started_at`, `finished_at`, `status`, `size_bytes`, `checksum`, `retention_until`, `storage_location` lógico (rechaza credenciales), `restore_tested_at` y `restore_result` (`record-restore-test`). |
| **Alertas por fallo o atraso RPO** | Obligatoria, sanitizada | `scripts/db/backup_retention.py check-alert` (exit `2` ante último run `failed` o atraso > RPO) + job `alert-on-failure` (webhook opcional + issue deduplicado en GitHub). |
| **Cifrado en tránsito** | Obligatorio (TLS) | `PGSSLMODE=require` (`check_recovery_source.py`); HTTPS sin redirecciones para Storage y Cloudflare R2. |
| **Cifrado en reposo** | OpenPGP AES-256 + SHA-256 | Cifrado asimétrico con clave pública validada por fingerprint de 40 caracteres (`RECOVERY_BACKUP_FINGERPRINT`). Clave privada y passphrase **nunca** viven en Git, GitHub Actions ni R2. |
| **Inmutabilidad / Anti-borrado** | Bucket R2 privado sin acceso público | URL pública R2 deshabilitada, 0 dominios públicos; Object Lock/retención recomendada bajo gate de Eduardo. |
| **Acceso mínimo** | Solo `ops` / `admin` (`service_role`) | `app_private.ops_backup_runs` con `ENABLE + FORCE ROW LEVEL SECURITY`, `REVOKE ALL` para `PUBLIC`, `anon`, `authenticated`, política restrictiva deny-all y sin `DELETE` en `service_role`. |

---

## 2. Alcance del Backup y Secretos

- **Incluido en el backup cifrado (`recovery.tar.gz.gpg`):**
  1. **Base de datos transacional completa:** roles (sin contraseñas en claro), `schema-pre`, `data`, `schema-post`, metadatos de seguridad/RLS/policies/grants/triggers/funciones/constraints, esquemas `public`, `app_private`, `growth_os`, `auth`, `storage` y ledger `supabase_migrations.schema_migrations`.
  2. **Storage:** catálogo `storage.buckets` + `storage.objects` y bytes binarios verificados por ETag + SHA-256.
  3. **Configuración no-secreta:** versionada en Git (`supabase/config.toml`, migraciones, workflows, Edge Functions, configuración de apps).
- **Excluido deliberadamente del backup (se reprovisiona desde cofre):**
  - Secretos de Supabase Vault, JWT secret, `SUPABASE_SERVICE_ROLE_KEY`, claves de API de terceros (Farmalink, Memed, Mercado Pago, Cloudflare, Brevo, Firebase/FCM) y certificados P12. **Nunca restaurar secretos desde dumps en claro.**

### Variables y Secretos requeridos para la rutina programada (solo por nombre)

Ningún valor se almacena en el repositorio. Para activar `.github/workflows/scheduled-backup-and-retention.yml` en `main`:

- **GitHub Secrets:**
  - `SUPABASE_DB_URL` — URI directa o session-pooler de solo lectura.
  - `SUPABASE_DB_PASSWORD` — Contraseña asociada.
  - `SUPABASE_SERVICE_ROLE_KEY` (o `SUPABASE_ACCESS_TOKEN` para lookup en memoria) — Lectura de objetos Storage.
  - `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` — Credenciales dedicadas acotadas al bucket privado de backups.
  - `R2_ENDPOINT` y `R2_BUCKET` *(fallback si no se definen `vars.BACKUP_R2_ENDPOINT` / `vars.BACKUP_R2_BUCKET`)* — Endpoint HTTPS y nombre del bucket privado R2 ya provisionados como secretos del repositorio.
  - `BACKUP_ALERT_WEBHOOK_URL` *(opcional)* — Webhook de alertas operativas (además del issue deduplicado en GitHub).
- **GitHub Repository Variables:**
  - `RECOVERY_BACKUP_PUBLIC_KEY` — Clave pública OpenPGP (armored).
  - `RECOVERY_BACKUP_FINGERPRINT` — Fingerprint primario de 40 caracteres hex en mayúsculas.
  - `BACKUP_R2_ENDPOINT` *(preferida; fallback a `secrets.R2_ENDPOINT`)* — Endpoint HTTPS del bucket privado R2 (`https://<account-id>.r2.cloudflarestorage.com`).
  - `BACKUP_R2_BUCKET` *(preferida; fallback a `secrets.R2_BUCKET`)* — Nombre del bucket privado (ej. `autamedica-recovery-offsite-2026`).
  - `BACKUP_R2_PREFIX` *(opcional, default `scheduled`)* — Prefijo lógico.
  - `BACKUP_RPO_MAX_HOURS` *(opcional, default `26`)*, `BACKUP_KEEP_DAILY` (`7`), `BACKUP_KEEP_WEEKLY` (`4`), `BACKUP_KEEP_MONTHLY` (`12`).

---

## 3. Responsables por Fase

| Rol | Responsabilidad concreta |
| --- | --- |
| **Incident Commander / Ops Lead** | Declara evento o ensayo, confirma el entorno destino aislado, aprueba el corte de backup a restaurar y firma el cierre Go/No-Go. |
| **DB / Infra Engineer** | Verifica integridad del ciphertext, ejecuta el restore de BD y reconciliación de ACLs, corre `scripts/db/verify_post_restore.py` y valida ledger de migraciones. |
| **Security / Key Custodian** | Entrega clave privada GPG + passphrase desde el custodio independiente (nunca por chat, correo no cifrado ni Git) y reprovisiona secretos desde el cofre aprobado. |
| **Application / Platform Engineer** | Reprovisiona Storage/Edge Functions/configuración no-secreta en el ambiente destino y ejecuta smoke tests funcionales sin exposición de datos reales. |

---

## 4. Procedimiento de Restore Paso a Paso (`BD → Storage → Config → Verificaciones`)

> [!CAUTION]
> **Regla de aislamiento absoluto:** Jamás apuntar un ensayo o restauración a producción (`qxjjrpksmwwrmubhvjew`). Antes de iniciar, confirmar que el entorno destino está vacío, desconectado de webhooks/pagos/SMS/email/Farmalink/Memed de producción y con `cron.launch_active_jobs='off'`.

### Paso 0 — Preparación, Aislamiento y Verificación del Ciphertext

1. Registrar hora exacta de inicio del incidente/ensayo (`T0`), responsable, ambiente destino y `backup_id` seleccionado desde el índice (`index.json` en R2 o `app_private.ops_backup_runs`).
2. Preparar una máquina de recuperación aprobada con Docker, Supabase CLI `2.122.0`, GnuPG, `psql` y `python3`, trabajando con `umask 077` en un directorio temporal privado fuera del repositorio Git.
3. Descargar desde Cloudflare R2 privado el conjunto del `backup_id`:
   - `recovery.tar.gz.gpg.part-*` (o `recovery.tar.gz.gpg`), `PARTS.sha256`, `SHA256SUMS`, `MANIFEST.txt`.
4. Verificar integridad antes de descifrar:
   ```bash
   umask 077
   sha256sum -c PARTS.sha256
   cat recovery.tar.gz.gpg.part-* > recovery.tar.gz.gpg
   sha256sum -c SHA256SUMS
   ```
   Comparar el SHA-256 resultante contra la evidencia independiente registrada en el ledger/índice. Si no coincide, **detener inmediatamente**.
5. Obtener la clave privada GPG y el archivo de passphrase desde el custodio independiente (permisos `0600`, fuera del repositorio).

### Paso 1 — Base de Datos (BD)

1. Provisionar una instancia PostgreSQL 17 aislada con la versión de imagen fijada (`17.6.1.084`) y sin datos previos.
2. Detener servicios aplicativos/workers, desactivar `pg_cron` (`ALTER SYSTEM SET cron.launch_active_jobs='off'; SELECT pg_reload_conf();`) y aislar la red de salida.
3. Ejecutar la restauración offline validada del paquete cifrado:
   ```bash
   python3 scripts/db/restore_retained_bundle.py \
     --bundle /ruta/privada/recovery.tar.gz.gpg \
     --sha256 "<SHA256_CONFIABLE_DEL_CIPHERTEXT>" \
     --key-file /ruta/escrow/recovery-private.asc \
     --key-passphrase-file /ruta/escrow/recovery-passphrase \
     --confirm RESTORE-RETAINED-qxjjrpksmwwrmubhvjew
   ```
   En una recuperación hacia un destino aislado persistente (staging/DR), aplicar exactamente el orden nativo de cuatro componentes bajo la misma versión de extensiones:
   1. `roles.sql`
   2. `schema-pre.sql`
   3. `data.sql`
   4. `schema-post.sql`
   5. Reconciliación exacta de owners y ACLs desde `table_acls` del manifiesto.
4. **Prohibido** eliminar constraints `NOT VALID` o modificar registros clínicos para forzar el paso de un restore. Cualquier error SQL invalida la corrida y exige corregir compatibilidad sobre un destino limpio.
5. Registrar hora de fin de restore de BD (`T_db`).

### Paso 2 — Storage (Metadatos + Objetos)

1. Confirmar que el catálogo `storage.buckets` y `storage.objects` fue restaurado en el Paso 1 sin pérdida de filas ni cambios en el flag `public` de buckets privados.
2. Rehidratar los binarios de Storage verificados por SHA-256 desde el bundle descifrado hacia el backend de objetos del entorno aislado, manteniendo la correspondencia `bucket_id` / `name` / `version` y **nunca** convirtiendo buckets privados en públicos.
3. Validar políticas reales de `storage.objects` en el entorno aislado:
   - Propietario autorizado lee su objeto y el SHA-256 descargado coincide con el manifiesto.
   - Acceso `anon` rechazado (`401`/`403`/`404`).
   - Segundo usuario sin relación clínica/organizacional rechazado.
   - Separación jurisdiccional AR ↔ BR preservada.
   *(Nota: el replay sintético de [RETAINED_STORAGE_API_REPLAY.md](RETAINED_STORAGE_API_REPLAY.md) verifica integridad de bytes, pero no sustituye la prueba con metadatos y políticas clínicas originales).*
4. Registrar hora de fin de Storage (`T_storage`).

### Paso 3 — Configuración (No-secretos + Secretos desde Cofre)

1. Verificar y aplicar configuración no-secreta desde el repositorio versionado utilizando el verificador de manifiesto (que rechaza cualquier valor con forma de secreto):
   ```bash
   python3 scripts/db/config_manifest.py capture --repo-root . --output /ruta/privada/config-manifest.json
   python3 scripts/db/config_manifest.py verify --repo-root . --manifest /ruta/privada/config-manifest.json
   ```
   Confirma `supabase/config.toml` (Auth, `enable_anonymous_sign_ins = false`, `major_version = 17`, `verify_jwt` por Edge Function), inventario de directorios de Edge Functions y catálogo de **nombres** de secretos a reprovisionar desde cofre (sin valores).
2. Reprovisionar **todos los secretos** exclusivamente desde el cofre/secret manager aprobado:
   - En recuperación DR real: secretos productivos rotados/vigentes en el cofre.
   - En ensayo aislado: credenciales **sandbox/dummy** que impidan cobros reales, emisión real de recetas/certificados o envío de notificaciones a pacientes/médicos reales.
3. Desplegar Edge Functions y artefactos de aplicación apuntando al ambiente destino (nunca apuntar DNS de ensayo a dominios productivos).
4. Registrar hora de fin de configuración (`T_config`).

### Paso 4 — Verificaciones Post-Restore

1. Ejecutar el verificador de solo lectura (sin emitir PII ni credenciales) contra el entorno aislado:
   ```bash
   python3 scripts/db/verify_post_restore.py \
     --dsn "postgresql://postgres:<PASS_AISLADA>@127.0.0.1:54322/postgres" \
     --migrations-dir supabase/migrations \
     --expected-manifest /ruta/privada/expected-manifest.json \
     --storage-bundle-manifest /ruta/privada/recovery.json \
     --anon-allowlist scripts/db/anon_rpc_allowlist.json \
     --require-all-public-rls \
     --require-ops-ledger \
     --output /ruta/privada/post-restore-report.json
   ```
   *(Para inspeccionar un contenedor Docker local offline directamente, usar `--container <nombre-contenedor>` en lugar de `--dsn`.)*
2. Revisar el reporte JSON generado (solo conteos agregados y booleanos):
   - **Tablas y filas agregadas:** `tables.divergences == []` y conteos coinciden con el manifiesto del backup.
   - **Storage:** `storage.orphan_objects_without_bucket == 0`, `storage.divergences == []`, `storage.objects_vs_metadata_checked == true`, `storage.objects_vs_metadata_divergences == []` y conteos/bytes por bucket reconciliados.
   - **Seguridad (RLS y Grants):**
     - `security.dangerous_table_privileges == []`
     - `security.anon_protected_table_privileges == []`
     - `security.exposed_private_tables == []`
     - `security.tables_without_rls_public == []` (excluyendo `public.spatial_ref_sys` y tablas de extensiones)
     - `security.storage_objects_rls_enabled == true`
     - `security.ops_backup_runs_locked_down == true`
     - `security.anon_executable_app_private_functions == []`
     - `security.anon_critical_rpc_violations == []`
     - `security.anon_allowlist_violations == []` (contra `scripts/db/anon_rpc_allowlist.json`)
     - `security.public_executable_functions == []`.
   - **Integridad referencial:** `referential_integrity.fk_violations_count == 0`.
   - **Ledger de migraciones (`#1052`):** `migrations.missing_in_db == []`, `migrations.extra_in_db == []` y `migrations.ledger_locked_down == true`.
3. Ejecutar smoke tests funcionales de la aplicación sobre el entorno aislado (sin exponer datos reales): arranque HTTP OK, login de cuenta de prueba, lectura/escritura controlada, denegación de accesos no autorizados.
4. Registrar hora de fin de verificaciones (`T_end`).

### Paso 5 — Limpieza Segura y Registro Ops

1. Destruir copias temporales descifradas y detener el agente GPG:
   ```bash
   gpgconf --homedir /ruta/temporal/keys --kill gpg-agent
   rm -rf /ruta/temporal
   ```
2. En el registro de backups (índice R2 mediante `scripts/db/backup_retention.py record-restore-test` y ledger `app_private.ops_backup_runs` mediante `service_role`), actualizar `restore_tested_at` y `restore_result` (JSON agregado sin PII) del `backup_id` ensayado.
3. Archivar el reporte qx (sin PII, sin nombres de archivos clínicos, sin secretos) siguiendo la plantilla de la Sección 6.

### Harness Sintético Aislado en CI (`.github/workflows/isolated-restore-drill.yml`)

- **Modo:** `workflow_dispatch` manual (`synthetic_only`) y `pull_request` sobre archivos de backup/restore. **Sin `schedule:` activo por defecto y producción deshabilitada por defecto.**
- **Ejecuta:** `scripts/db/isolated_restore_smoke.py --repo-root .` (sin credenciales de producción ni acceso externo; crea BD local desechable con todas las migraciones del repo + datos/objetos sintéticos, cifra con clave GPG efímera, destruye el origen, restaura offline en orden `BD → Storage → Config → Verificaciones`, valida `verify_post_restore.py` + `config_manifest.py` + `backup_retention.py` con fallo y atraso RPO simulados, y destruye todo el entorno efímero).
- **Límite explícito:** Valida el harness completo con datos sintéticos (`synthetic_only: true`, `production_recovery_accredited: false`). No sustituye el ensayo real con backup de producción y clave escrow independiente (gate separado de Eduardo).

---

## 5. Criterios de Éxito (Go / No-Go)

El restore / ensayo se considera **APROBADO** únicamente si se cumplen **todos** los criterios siguientes:

- [ ] Ciphertext verificado por SHA-256 contra evidencia independiente antes de descifrar.
- [ ] Restore completado en orden estricto `BD → Storage → Config → Verificaciones` sin suprimir errores SQL ni relajar constraints/RLS.
- [ ] `scripts/db/verify_post_restore.py` termina con `exit 0` y `"passed": true`, `"divergences_count": 0`.
- [ ] Ledger `supabase_migrations.schema_migrations` coincide exactamente con `supabase/migrations/` del commit restaurado.
- [ ] `app_private.ops_backup_runs` mantiene RLS + FORCE RLS y cero privilegios para `anon`/`authenticated`.
- [ ] Cero funciones críticas o fuera de allowlist ejecutables por `anon`.
- [ ] Storage reconciliado (`orphan_objects_without_bucket == 0`, conteos/bytes por bucket coinciden) y pruebas negativas de acceso (`anon` / cross-user) denegadas.
- [ ] Aplicación levanta y pasa smoke tests en ambiente aislado sin salida a servicios externos de producción ni exposición de PII.
- [ ] Duración medida (`T_end - T0`) y edad del backup (RPO medido) registradas y comparadas honestamente contra las metas (`RPO <= 24h`, `RTO <= 4h`).
- [ ] Material temporal descifrado y contenedores efímeros destruidos al finalizar.

---

## 6. Ensayos Periódicos y Plantilla de Reporte qx (sin PII)

- **Cadencia objetivo:** 1 ensayo mensual calendarizado en ambiente aislado + 1 ensayo obligatorio tras upgrades mayores de PostgreSQL/Supabase o cambios mayores de Storage/Auth.
- **Formato de reporte archivado (sin PII, sin secretos, sin dumps):**

```markdown
## Reporte de Ensayo de Restore — YYYY-MM-DD
- **Backup ID / Timestamp:** `<backup_id>` (`<started_at UTC>`)
- **Ubicación lógica:** `r2://<bucket>/<prefix>/<backup_id>`
- **SHA-256 ciphertext:** `<sha256>`
- **Entorno aislado usado:** `<runner / máquina aislada>`
- **Duración backup (original):** `<X min>`
- **Duración restore:** BD `<X s>` | Storage `<X s>` | Config `<X s>` | Verificaciones `<X s>` | **Total `<X min>`**
- **RPO medido vs meta (<= 24h):** `<X h>` (`CUMPLE` / `NO CUMPLE`)
- **RTO medido vs meta (<= 4h):** `<X min>` (`CUMPLE` / `NO CUMPLE`)
- **Conteos agregados BD:** `<N>` tablas, `<M>` filas totales, `<0>` divergencias
- **Conteos agregados Storage:** `<B>` buckets, `<O>` objetos, `<Bytes>` bytes, `<0>` huérfanos
- **Seguridad (RLS/Grants/Anon RPCs):** `PASS` / `FAIL`
- **Ledger de migraciones vs repo:** `<N>/<N>` (`0` faltantes, `0` extras)
- **Integridad referencial (FKs):** `<K>` validadas, `<0>` violaciones
- **Último backup válido verificado:** `<backup_id>` (`<timestamp>`)
- **Divergencias encontradas:** `0` (o listado agregado sin PII)
- **Veredicto:** `APROBADO` / `RECHAZADO`
```
