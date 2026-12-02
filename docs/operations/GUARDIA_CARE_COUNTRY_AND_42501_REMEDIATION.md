# Runbook de Remediación — AutaMedica Guardia (`care_country` + `SQLSTATE 42501`)

## 1. Diagnóstico raíz (Auditoría de Producción)

El fallo masivo en solicitudes de Guardia para pacientes autenticados (ej. caso Reina Mosquera) no proviene de datos incorrectos ingresados por el paciente, sino de **dos defectos estructurales independientes** más **brechas de diagnóstico en Android**:

1. **Deuda histórica de `patients.care_country` (P0):**
   - `1.689` de `1.768` pacientes activos vinculados (**95,5 %**) tenían `care_country IS NULL` tras introducir `20261101010000_separate_clinical_care_countries.sql` sin backfill auditable.
   - Tanto RLS/triggers en Supabase como los clientes web/Android bloquean el alta de Guardia cuando `patients.care_country IS NULL`.
2. **Regresión de permisos SQL `SQLSTATE 42501` (P0):**
   - `public.pharmacy_dispatch_pricing_configs` tiene `REVOKE ALL` para `anon` y `authenticated` (`20261115110000`).
   - En Producción, `public.set_jordan_br_dispatch_quote()` continuaba como `SECURITY INVOKER` porque la migración correctiva `20261121190000_fix_pharmacy_dispatch_quote_trigger_security_definer.sql` no estaba aplicada.
   - Cuando un paciente autenticado en Argentina (sin referido) inserta directamente en `public.pharmacy_dispatch_requests` como `authenticated`, Postgres aborta con `42501 permission denied for table pharmacy_dispatch_pricing_configs`.
3. **Brechas en cliente Android (P0/P1):**
   - `classifyIntakeCreationFailure()` agrupaba `permission denied` / `42501` bajo `"No se pudo autorizar la solicitud. Revisá tus datos de paciente."`, enmascarando el error SQL interno como culpa del paciente.
   - `PharmacyDispatchRepositoryImpl` devolvía el mismo error (`care_country_or_patient_profile_required`) tanto si faltaba la fila en `patients` como si `care_country IS NULL`.
   - `PharmacyIntakeViewModel.submitRequest()` reintentaba `persistSelectedCareCountry()` sin setear `pendingSubmitAfterCountryPersistence = true`, y un fallo transitorio de `getCareCountry()` al cargar perfil dejaba `isAuthenticated = false`.

---

## 2. Qué resuelve este cambio

### A. Migración SQL auditable y fail-closed

Archivo: `supabase/migrations/20261202231000_guardia_patient_care_country_backfill_and_audit.sql`
Test contractual CI: `supabase/tests/patient_care_country_backfill_contract.sql` (ejecutado en `CI/Database & RLS`).

- **Idempotencia del trigger P0:** reafirma `SECURITY DEFINER SET search_path = ''` y ACLs `service_role`-only en `public.set_jordan_br_dispatch_quote()` y `app_private.guard_jordan_br_referral()`, manteniendo `pharmacy_dispatch_pricing_configs` revocado de `anon`/`authenticated`.
- **Clasificación basada únicamente en evidencia clínica/documental verificable** (`app_private.classify_patient_care_country_candidates()`):
  - **Evidencia `AR`:** `identity_status = 'verified_renaper'` o `official_cuil`, `cuil` (11 dígitos), `dni` (6–9 dígitos), dispatch previo `AR` no cancelado, receta no-draft de Farmalink o médico `AR`, o turno confirmado/completado con médico `AR`.
  - **Evidencia `BR`:** `cpf` válido con dígito verificador Receita Federal (`app_private.is_valid_brazilian_cpf`), `cns` (15 dígitos), `telemedicine_consent_version` `br-*`, billetera `BRL`, dispatch previo `BR` no cancelado, receta no-draft `BR`/Memed/médico `BR`, o turno confirmado/completado con médico `BR`.
  - **Exclusiones estrictas (nunca usadas para inferir país):** `patients.timezone` (tiene default histórico `'America/Argentina/Buenos_Aires'`), locale de UI, prefijo telefónico y billeteras `ARS` heredadas sin evidencia clínica.
  - **Regla fail-closed:** registros con país ya fijado (`already_set`), evidencia contradictoria `AR + BR` (`conflict_manual_review`) o sin evidencia (`unresolved_no_evidence`) **no se modifican**.
- **Auditoría inmutable:** cada fila normalizada queda registrada en `app_private.patient_care_country_backfill_audit` con fuentes exactas y timestamp.
- **Sin mutación automática al desplegar la migración:** el operador revisa primero `preview` + `dry_run = true` antes de ejecutar `apply(false)`.

### B. Taxonomía de errores y persistencia de país en Android

| Categoría | Códigos backend / repo | Clave UI localizada (`es-AR` / `pt-BR`) |
| --- | --- | --- |
| **Identidad / sesión** | `invalid_mobile_session`, `dispatch_request_identity_denied`, `http 401`, `jwt expired` | `pharmacy_flow_error_session` |
| **Rol no paciente** | `dispatch_patient_role_required` | `pharmacy_flow_error_patient_role` |
| **Perfil paciente faltante** | `patient_profile_missing`, `care_country_or_patient_profile_required` | `pharmacy_flow_error_patient_profile` |
| **País clínico faltante (`NULL`)** | `care_country_required`, `pharmacy_dispatch_country_required` | `pharmacy_flow_error_country_required` |
| **Conflicto de país** | `care_country_dispatch_mismatch`, `care_country_already_selected`, `patient_inactive_or_country_mismatch` | `pharmacy_flow_error_country_mismatch` |
| **Error interno permisos SQL (`42501`)** | `pharmacy_dispatch_pricing_configs`, `permission denied for table`, `permission denied for relation` | `pharmacy_flow_error_server_permission` |
| **Denegación RLS / autorización** | `http 403`, otros `42501` / `permission denied` | `pharmacy_flow_error_authorization` |

---

## 3. Procedimiento de ejecución en Producción (post-merge a `main`)

> No ejecutar mutaciones directas sin revisar primero la vista previa de conteos.

### Paso 1 — Aplicar trigger `SECURITY DEFINER` (inmediato)

Ejecutar el workflow `.github/workflows/supabase-apply-migration.yml` en GitHub Actions:
- `target_env`: `production`
- `migration_file`: `supabase/migrations/20261121190000_fix_pharmacy_dispatch_quote_trigger_security_definer.sql`

Verificación de solo lectura:
```sql
SELECT p.proname, p.prosecdef, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname = 'set_jordan_br_dispatch_quote')
   OR (n.nspname = 'app_private' AND p.proname = 'guard_jordan_br_referral');
```
Resultado esperado: `prosecdef = true` y `proconfig = {search_path=""}` en ambas funciones.

### Paso 2 — Instalar migración de backfill y auditoría

Ejecutar `.github/workflows/supabase-apply-migration.yml`:
- `target_env`: `production`
- `migration_file`: `supabase/migrations/20261202231000_guardia_patient_care_country_backfill_and_audit.sql`

### Paso 3 — Inspección previa (dry-run, cero escrituras)

```sql
SELECT * FROM app_private.preview_patient_care_country_backfill();
SELECT * FROM app_private.apply_patient_care_country_backfill(true);
```

Verificar antes de continuar:
- `already_set_count` coincide con las cuentas existentes con país (`~79`).
- `ready_ar_count` y `ready_br_count` provienen exclusivamente de evidencia documental/clínica.
- Revisar el conteo de `conflict_manual_review` y `unresolved_no_evidence` (quedarán en `NULL` para selección explícita del paciente o resolución asistida).

### Paso 4 — Ejecutar normalización auditable

```sql
SELECT * FROM app_private.apply_patient_care_country_backfill(false);
```

Verificar idempotencia y auditoría:
```sql
SELECT resolution_status, applied_care_country, count(*)
FROM app_private.patient_care_country_backfill_audit
GROUP BY 1, 2
ORDER BY 1, 2;
```

---

## 4. Criterios obligatorios de cierre

La remediación queda cerrada únicamente al comprobar todos los puntos:

- [ ] Paciente antiguo normalizado (sin edición manual): crea solicitud de Guardia sin `42501`.
- [ ] Paciente antiguo sin evidencia (país `NULL`): selecciona país en Android/Web, persiste en `patients.care_country` y envía en el mismo flujo.
- [ ] Paciente nuevo: alta y solicitud de Guardia autorizadas.
- [ ] Circuito Argentina (`AR` / `ARS`) operativo end-to-end.
- [ ] Circuito Brasil (`BR` / `BRL`) operativo end-to-end.
- [ ] Renovación de receta operativa sin pérdida de aislamiento entre países (`AR` vs `BR`).
- [ ] Cero errores `SQLSTATE 42501` en logs de Supabase / Sentry.
