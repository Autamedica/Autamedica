# Runbook de Paridad Staging — `public.pharmacy_dispatch_requests` AR/BR (`#688`)

- **Fecha:** 2026-12-21
- **Owner:** Ingeniería / Operaciones AutaMedica
- **TTL / Revisión:** Hasta verificar paridad estructural en staging `qqevyncgnanpmvauehys` y aprobación formal de GO para E2E de pagos TEST
- **Issue de referencia:** `#688` — *P0 staging parity: restore AR/BR pharmacy dispatch schema before payment E2E*
- **Entorno objetivo:** Staging `qqevyncgnanpmvauehys` (nunca producción `qxjjrpksmwwrmubhvjew`)

> [!IMPORTANT]
> **No se agrega migración SQL duplicada.** Las migraciones oficiales que crean `patient_cpf`, `care_country` y los checks/triggers de aislamiento AR/BR en `public.pharmacy_dispatch_requests` **ya existen en `supabase/migrations/`**. Este documento inventaría dichas migraciones en orden estricto de dependencia y define el runbook seguro de aplicación en staging.
> **Aplicar cualquier migración sobre staging (`qqevyncgnanpmvauehys`) requiere autorización explícita de Eduardo.**

---

## 1. Diagnóstico y Decisión de Repositorio

- **Estado reportado en `#688`:** en staging (`qqevyncgnanpmvauehys`), la tabla `public.pharmacy_dispatch_requests` carece de las columnas `care_country` y `patient_cpf`, mientras que producción (`qxjjrpksmwwrmubhvjew`) sí las posee mediante las migraciones oficiales de materialización de paciente y separación clínica por país.
- **Divergencia histórica documentada de staging:** según [JORDAN_BASELINE.md](../jordan/JORDAN_BASELINE.md) y [staging-environment.md](staging-environment.md), al corte `2026-11-28` staging registraba `227` migraciones frente a `387` en producción (`175` comunes, `52` staging-only y `212` prod-only), y le faltaban objetos clave del circuito (`pharmacy_guest_dispatch_sessions`, `dispatch_offers`, `pharmacy_dispatch_pricing_configs`) además de las columnas y guardas AR/BR en `pharmacy_dispatch_requests`.
- **Prohibiciones operativas:**
  - **Nunca** ejecutar `supabase db push --include-all` contra staging (`qqevyncgnanpmvauehys`) por la divergencia de historial.
  - **Nunca** modificar ni ejecutar escrituras en producción (`qxjjrpksmwwrmubhvjew`), ni copiar datos reales de pacientes o credenciales desde producción hacia staging.
  - **Nunca** habilitar `ENABLE_JORDAN_PAYMENTS` ni flags de pago en este cambio ni durante la nivelación de esquema.

---

## 2. Inventario Oficial de Migraciones (`pharmacy_dispatch_requests` AR/BR) y Orden de Dependencia

Todas las migraciones listadas a continuación ya viven en `supabase/migrations/` en `main`. Deben verificarse contra `supabase_migrations.schema_migrations` de staging (`qqevyncgnanpmvauehys`) y aplicarse **únicamente las faltantes**, respetando el orden cronológico de dependencia:

### Fase A — Prerrequisitos base de tabla, autoría e identidad paciente (`patient_cpf`)

| Orden | Archivo en `supabase/migrations/` | Qué crea / modifica en el esquema | Dependencia / Nota para staging |
| --- | --- | --- | --- |
| 1 | `20260830021500_add_brazil_digital_prescriptions.sql` | Agrega `patients.cpf`, `patients.cns`, `profiles.cpf` y soporte BR en `doctor_licenses` / `prescriptions`. | Prerrequisito de `ensure_dispatch_patient()` que inserta/actualiza `patients.cpf`. |
| 2 | `20260919000000_pharmacy_on_demand_dispatch.sql` | Crea `public.pharmacy_dispatch_requests`, `public.doctor_duty_status`, `public.pharmacy_kiosks` y `public.dispatch_offers`. | Tabla base ya presente parcialmente en staging; verificar columnas iniciales. |
| 3 | `20260921203000_pharmacy_dispatch_patient_ownership.sql` | Agrega `requested_by_user_id` a `pharmacy_dispatch_requests` y RLS confinada. | Prerrequisito directo: `assign_dispatch_patient_id()` lee `NEW.requested_by_user_id`. |
| 4 | `20260922000000_expire_stale_dispatch_requests_cron.sql` | Agrega `updated_at` a `pharmacy_dispatch_requests`. | Prerrequisito de `UPDATE public.pharmacy_dispatch_requests SET updated_at = NOW()`. |
| 5 | **`20260922210000_dispatch_patient_materialization.sql`** | Agrega `patient_id` (`FK -> patients(id)`) y **`patient_cpf TEXT`** en `pharmacy_dispatch_requests`, relaja `patient_dni DROP NOT NULL`, crea `ensure_dispatch_patient()` y trigger `tr_dispatch_assign_patient_id`. | **Faltante en staging según `#688` (`patient_cpf`).** Depende de `patients.cpf` y `requested_by_user_id`. |
| 6 | `20260924020000_harden_rpc_security_and_unify_dispatch_schema.sql` | Agrega `call_id`, `guest_invite_id`, `price_brl` y re-apunta FK de `dispatch_offers` a `pharmacy_dispatch_requests(id)`. | `dispatch_offers` figura faltante en staging según `JORDAN_BASELINE.md`. |
| 7 | `20261026065305_prod_protect_dispatch_immutable_clinical_fields_20261026.sql` | Crea `guard_pharmacy_dispatch_update()` y trigger `trg_guard_pharmacy_dispatch_update`. | Protege inmutabilidad de campos clínicos y de asignación en `UPDATE`. |
| 8 | `20261026144000_secure_dispatch_push_rpc.sql` | Crea `app_private.send_authenticated_dispatch_push()`. | Prerrequisito directo de `match_dispatch_doctors()` y `notify_on_duty_doctors_on_dispatch()`. |

### Fase B — Columna `care_country` y checks/triggers de aislamiento AR/BR

| Orden | Archivo en `supabase/migrations/` | Qué crea / modifica en `pharmacy_dispatch_requests` y aislamiento AR/BR | Dependencia / Nota para staging |
| --- | --- | --- | --- |
| 9 | **`20261101010000_separate_clinical_care_countries.sql`** | Crea esquema `app_private`, `doctors.care_country` (generada), `patients.care_country`, **`pharmacy_dispatch_requests.care_country text CHECK (care_country IN ('AR','BR'))`**, `app_private.guard_dispatch_care_country()`, trigger **`zz_country_dispatch`**, y actualiza `assign_dispatch_patient_id()`, `match_dispatch_doctors()`, `claim_dispatch_offer()` y `notify_on_duty_doctors_on_dispatch()`. | **Faltante en staging según `#688` (`care_country`).** Introduce la separación clínica AR/BR en toda la ruta de despacho. |
| 10 | `20261104043000_isolate_guest_pharmacy_patients.sql` | Endurece `assign_dispatch_patient_id()` para aislar pacientes guest por visita (nunca reutiliza historia clínica por DNI/CPF aunque coincida país), exige `care_country IN ('AR','BR')` (`care_country_required` / `care_country_dispatch_mismatch`), revoca `INSERT` a `anon` y limita `pharmacy_dispatch_requests_insert_kiosk_or_owner` a `authenticated`. | Requerida por `pharmacy_guest_identity_isolation.sql`. |
| 11 | `20261104081000_commercial_referral_partner_capture.sql` | Crea `commercial_referral_partners` (seed `JORDAN`), agrega `referral_partner_id` y trigger `guard_pharmacy_referral_attribution_update`. | Prerrequisito para atribución comercial y guardas Jordan. |
| 12 | `20261104092000_pharmacy_dispatch_payment_referral_ledger.sql` | Crea `pharmacy_dispatch_payments`, `commercial_referral_commissions`, `guard_pharmacy_dispatch_payment()` y `sync_pharmacy_referral_commission()`. | Prerrequisito del circuito de pagos y comisiones aisladas por país. |
| 13 | `20261105001545_guard_jordan_br_only_referrals.sql` *(reconciliación idempotente: `20261111085500_guard_jordan_br_only_referrals.sql`)* | Crea `app_private.guard_jordan_br_referral()` y trigger `zz_jordan_br_referral` en `pharmacy_dispatch_requests`. | Nota: si la `20261111085500` no aplica sobre un staging que ya recibió la `20261105001545`, verificar ledger antes de registrar. |
| 14 | `20261105045000_gate_clinical_dispatch_by_admin_approval.sql` | Crea `app_private.is_doctor_dispatch_approved(uuid)`. | Prerrequisito de `match_dispatch_doctors()` y `claim_dispatch_offer()` desde `20261105050000`. |
| 15 | `20261105050000_persistent_pharmacy_dispatch_queue.sql` | Crea índice `idx_pharmacy_dispatch_waiting_market_fifo(care_country, created_at, id)` y cola persistente sin TTL de 25 s. | Depende de `care_country` e `is_doctor_dispatch_approved()`. |
| 16 | `20261105080000_guest_pharmacy_queue_recovery.sql` | Crea `public.pharmacy_guest_dispatch_sessions` y trigger `trg_revoke_closed_pharmacy_guest_session`. | Faltante en staging según `JORDAN_BASELINE.md`. |
| 17 | `20261108091000_jordan_br_dispatch_exact_79_40.sql` | Agrega `doctor_fee_brl` y trigger `trg_set_jordan_br_dispatch_quote` (`set_jordan_br_dispatch_quote()`). | Prerrequisito del trigger de cotización por país. |
| 18 | `20261114000253_fix_guest_qr_dispatch_country_match_20261114.sql` y `20261114000838_allow_null_patient_guest_dispatch_country_guard_20261114.sql` | Ajustan `match_dispatch_doctors()` y `app_private.guard_dispatch_care_country()` para aceptar dispatches guest con `patient_id IS NULL` manteniendo `care_country` obligatorio. | Evita falso bloqueo en flujo QR sin fila previa en `patients`. |

### Fase C — Precios por país AR/BR, lifecycle de pago, permisos `SECURITY DEFINER` y guardas de moneda/mercado

Estas migraciones completan la paridad necesaria para el E2E de pagos y los tres tests SQL de aislamiento:

| Orden | Archivo en `supabase/migrations/` | Qué crea / modifica | Dependencia / Motivo |
| --- | --- | --- | --- |
| 19 | `20261114230216_operational_governance_center.sql` | Crea `platform_operational_domains` y `platform_operational_switches`. | Prerrequisito directo de `match_dispatch_doctors()` en `20261115110000`. |
| 20 | `20261115110000_country_aware_pharmacy_pricing.sql` | Crea `pharmacy_dispatch_pricing_configs` (`BR`/`BRL`, `AR`/`ARS`), agrega `price_minor`, `doctor_fee_minor`, `currency` a `pharmacy_dispatch_requests` y `dispatch_offers`, y actualiza `set_jordan_br_dispatch_quote()` y `guard_jordan_br_referral()`. | Faltante en staging según `JORDAN_BASELINE.md`. |
| 21 | `20261115113000_dynamic_dispatch_doctor_earning_and_referral_commission.sql` | Actualiza `record_pharmacy_dispatch_doctor_earning()` y `sync_pharmacy_referral_commission()` con `care_country` y `COALESCE(d.patient_cpf, d.patient_dni)`. | Requerida por conciliación de comisiones AR/BR. |
| 22 | `20261115130000_country_aware_dispatch_offer_acceptance.sql` y `20261115140000_separate_consultation_and_doctor_offer_quotes.sql` | Exigen coincidencia de `care_country`, `currency` y `doctor_fee_minor` en `claim_dispatch_offer()`. | Cierra inconsistencias de oferta vs cotización por país. |
| 23 | `20261115165135_ensure_wallet_currency_from_care_country.sql` | Resuelve moneda de wallet (`ARS`/`BRL`) desde `care_country`. | Evita `billing_currency_conflict` en billetera. |
| 24 | `20261116040100_patient_official_identity_renaper.sql` y `20261116042000_pharmacy_dispatch_lgpd_consent.sql` | Columnas RENAPER (`identity_status`, etc.) y `lgpd_consent` en `pharmacy_dispatch_requests`. | Requeridas por contratos de alta AR/BR. |
| 25 | `20261117123000_pharmacy_dispatch_pending_payment_status.sql` y `20261117123001_pharmacy_payment_first_dispatch_lifecycle.sql` | Agrega enum `'pending_payment'`, `payment_started_at`, `search_started_at`, `dispatch_activation_result`. | Requerida por payment-first y `clinical_country_isolation.sql` (`search_started_at`). |
| 26 | `20261121015000_pharmacy_country_isolation_p0.sql` y `20261121015001_pharmacy_legacy_country_quarantine.sql` | Aislamiento AR/BR en farmacias y órdenes de dispensación. | Requerida por aislamiento completo de farmacia. |
| 27 | `20261121190000_fix_pharmacy_dispatch_quote_trigger_security_definer.sql` | Reemplaza `set_jordan_br_dispatch_quote()` y `guard_jordan_br_referral()` con `SECURITY DEFINER SET search_path = ''`. | Evita `SQLSTATE 42501` al leer `pharmacy_dispatch_pricing_configs` desde `authenticated`. |
| 28 | `20261129090000_jordan_financial_ledger_and_composite_referral_key.sql` | Llave compuesta normalizada (`care_country` + `patient_cpf`/`patient_dni` + `patient_phone`) y ledger financiero. | Requerida por `pharmacy_referral_commission_isolated.sql`. |
| 29 | `20261202031500_jordan_ar_refunds_and_partner_payout_destinations.sql` | Reembolsos AR (`ARS`) y destinos de payout por `care_country`. | Paridad AR/BR en ledger y devoluciones. |
| 30 | `20261218181000_patient_care_country_switch.sql` | Crea `app_private.guard_dispatch_market()` (triggers `aa_dispatch_input_market` y `trg_dispatch_checked_market` en `pharmacy_dispatch_requests`), `trg_dispatch_payment_market` en `pharmacy_dispatch_payments`, y `set_my_care_country()`. | Requerida por `clinical_country_isolation.sql` (`billing_currency_conflict` y switch controlado de país). |

---

## 3. Runbook Exacto de Aplicación en Staging (`qqevyncgnanpmvauehys`)

> [!CAUTION]
> **Gate de Autorización:** Ningún paso de escritura (Pasos 2, 4 y 6 si se corre fuera de CI descartable) debe ejecutarse en staging sin autorización explícita de Eduardo. Nunca apuntar estos comandos a producción (`qxjjrpksmwwrmubhvjew`).

### Paso 1 — Inspección de solo lectura previa (cero escrituras)

Consultar el estado real en `qqevyncgnanpmvauehys` antes de tocar nada:

```sql
-- 1. Verificar qué versiones del inventario ya están registradas en staging
SELECT version, name
FROM supabase_migrations.schema_migrations
WHERE version >= '20260830021500'
ORDER BY version;

-- 2. Verificar columnas actuales de public.pharmacy_dispatch_requests
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'pharmacy_dispatch_requests'
ORDER BY ordinal_position;

-- 3. Verificar constraints y triggers actuales en public.pharmacy_dispatch_requests
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.pharmacy_dispatch_requests'::regclass;

SELECT tgname, tgenabled
FROM pg_trigger
WHERE tgrelid = 'public.pharmacy_dispatch_requests'::regclass
  AND NOT tgisinternal;
```

### Paso 2 — Backup lógico previo obligatorio e integridad verificada

Antes de ejecutar cualquier DDL en staging (`qqevyncgnanpmvauehys`), generar y verificar respaldo lógico completo usando los scripts del repositorio (apuntando **exclusivamente** a la URL de conexión de staging):

```bash
export SUPABASE_DB_URL="<STAGING_POSTGRES_URL_qqevyncgnanpmvauehys>"
export BACKUP_DIR="$HOME/.local/share/autamedica/backups-staging-688"

bash scripts/db/create-supabase-logical-backup.sh
# Verificar el directorio generado:
bash scripts/db/verify-supabase-logical-backup.sh "$BACKUP_DIR/<TIMESTAMP>"
```

Si `verify-supabase-logical-backup.sh` falla, **abortar** antes de aplicar migraciones.

### Paso 3 — Validación previa en base local descartable (sin tocar hosted DB)

Confirmar primero en Postgres descartable (o en el job `Database & RLS` de `.github/workflows/ci.yml`) que el replay completo y los tests SQL pasan en el mismo SHA de `main`:

```bash
supabase start
supabase db reset --local
```

### Paso 4 — Aplicación ordenada de migraciones faltantes en Staging

Con autorización explícita de Eduardo, aplicar **únicamente** las migraciones ausentes identificadas en el Paso 1, **en el orden exacto de la Sección 2** (Fase A → Fase B → Fase C), usando el workflow controlado `.github/workflows/supabase-apply-migration.yml` con:
- `target_env`: `staging` (`qqevyncgnanpmvauehys`)
- `migration_file`: ruta exacta de cada archivo en `supabase/migrations/<version>_<name>.sql`

Reglas durante la aplicación:
1. **No** usar `supabase db push --include-all`.
2. **No** modificar flags ni activar `ENABLE_JORDAN_PAYMENTS`.
3. Si falla un paso, **detener** la secuencia y restaurar desde el backup del Paso 2 en lugar de aplicar parches manuales sin versionar.

### Paso 5 — Verificación estructural post-aplicación en Staging (solo lectura `SELECT`)

```sql
-- Columnas obligatorias en pharmacy_dispatch_requests
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'pharmacy_dispatch_requests'
  AND column_name IN ('patient_id', 'patient_cpf', 'care_country', 'currency', 'price_minor', 'doctor_fee_minor', 'search_started_at');

-- Check constraint de país AR/BR
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.pharmacy_dispatch_requests'::regclass
  AND contype = 'c';

-- Triggers de materialización y aislamiento AR/BR
SELECT tgname, tgenabled
FROM pg_trigger
WHERE tgrelid = 'public.pharmacy_dispatch_requests'::regclass
  AND tgname IN (
    'tr_dispatch_assign_patient_id',
    'zz_country_dispatch',
    'zz_jordan_br_referral',
    'trg_set_jordan_br_dispatch_quote',
    'aa_dispatch_input_market',
    'trg_dispatch_checked_market'
  );

-- Verificar SECURITY DEFINER y search_path='' en triggers de quote/referral
SELECT n.nspname, p.proname, p.prosecdef, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('set_jordan_br_dispatch_quote', 'assign_dispatch_patient_id'))
   OR (n.nspname = 'app_private' AND p.proname IN ('guard_dispatch_care_country', 'guard_jordan_br_referral', 'guard_dispatch_market'));
```

### Paso 6 — Tests SQL obligatorios a correr (en transacción aislada `ROLLBACK` / base descartable)

Una vez que la paridad de esquema esté completa (o en el replay local/descartable de validación), correr en orden estos tres contratos SQL de aislamiento (cada uno verifica `autamedica.isolated_test = 'on'` y cierra con `ROLLBACK;`):

```bash
psql "$TARGET_ISOLATED_DB_URL" -v ON_ERROR_STOP=1 -c "SET autamedica.isolated_test = 'on'" -f supabase/tests/clinical_country_isolation.sql
psql "$TARGET_ISOLATED_DB_URL" -v ON_ERROR_STOP=1 -c "SET autamedica.isolated_test = 'on'" -f supabase/tests/pharmacy_guest_identity_isolation.sql
psql "$TARGET_ISOLATED_DB_URL" -v ON_ERROR_STOP=1 -c "SET autamedica.isolated_test = 'on'" -f supabase/tests/pharmacy_referral_commission_isolated.sql
```

> [!WARNING]
> **Prerrequisito para correr los 3 tests SQL sobre staging:** los tres archivos usan datos sintéticos y `ROLLBACK;`, pero `clinical_country_isolation.sql` requiere además que staging tenga aplicadas todas las migraciones clínicas/país asociadas (`set_my_care_country`, `pharmacy_dispatch_pricing_configs`, `pharmacy_dispatch_payments`, `commercial_referral_partners`, etc.) y `UPDATE public.pharmacy_dispatch_pricing_configs` dentro de la transacción de prueba. Confirmar primero el Paso 1 y el backup del Paso 2.

---

## 4. Qué Sigue Bloqueado Después de Este PR

Este PR deja **únicamente** el inventario oficial de migraciones y el runbook de aplicación en staging. **No** ejecuta escrituras en staging ni en producción. Continúa bloqueado el **E2E de pago TEST (MLA / MLB)** hasta que se cumplan todos los puntos siguientes:

1. **Autorización de Eduardo y ejecución del runbook en staging (`qqevyncgnanpmvauehys`):** backup verificado + aplicación ordenada de las migraciones faltantes + aprobación de los tres tests SQL (`clinical_country_isolation`, `pharmacy_guest_identity_isolation`, `pharmacy_referral_commission_isolated`).
2. **Paridad de tablas satélites y RPCs de pago:** asegurar presencia en staging de `pharmacy_dispatch_payments`, `pharmacy_dispatch_pricing_configs`, `pharmacy_guest_dispatch_sessions`, `dispatch_offers`, `commercial_referral_partners` y `commercial_referral_commissions`.
3. **Aislamiento de credenciales TEST de proveedores:** credenciales sandbox/TEST de Mercado Pago (MLB y MLA), webhook/broker de staging sin acceso a tokens productivos, tokens FCM/SFU dedicados a QA y fixtures sintéticos AR/BR sin PII real.
4. **Control de bandera:** `ENABLE_JORDAN_PAYMENTS` permanece fuera del alcance de este cambio y deshabilitado en producción hasta superar las puertas de liberación.
