-- #1051. Run standalone in psql -X for a read-only snapshot before/after
-- rollout. The disposable contract reuses this query as a live view so its
-- canary grants are evaluated against exactly the same signatures.
\if :{?anonymous_rpc_replay}
CREATE TEMP VIEW exposed_functions AS
\else
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
WITH exposed_functions AS (
\endif
WITH reviewed(signature, allow_anon, allow_service) AS (
  -- All 13 reviewed definers require authenticated EXECUTE. Only these
  -- four guest signatures may also allow anon. See docs/security/rpc-anon-1051.md.
  VALUES
    ('public.create_pharmacy_consultation_request(uuid,text,text,text,text,text,text)', true, true),
    ('public.get_pharmacy_consultation_request_status(uuid)', true, true),
    ('public.cancel_pharmacy_consultation_request(uuid,text)', true, true),
    ('public.get_country_on_duty_capacity(text)', true, true),
    ('public.is_clinically_approved_doctor()', false, true),
    ('public.is_clinically_authorized_doctor_read()', false, true),
    ('public.is_clinically_authorized_doctor_read_for_patient(uuid)', false, true),
    ('public.doctor_has_patient_read_access(uuid)', false, true),
    ('public.has_clinical_legacy_patient_read_grant(uuid)', false, true),
    ('public.search_doctor_eligible_patients(text,integer,text,uuid,uuid)', false, false),
    ('public.take_triage_case(uuid)', false, false),
    ('public.get_or_create_p2p_chat_session(uuid,uuid,text)', false, false),
    ('public.revoke_medical_record_authorization(uuid)', false, false)
), functions AS (
  SELECT p.oid, p.pronamespace, p.proname, p.prosecdef,
         (SELECT setting FROM unnest(p.proconfig) setting
          WHERE starts_with(setting, 'search_path=')) AS path_setting,
         has_function_privilege('anon', p.oid, 'EXECUTE') AS anonymous,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') AS signed_in,
         has_function_privilege('service_role', p.oid, 'EXECUTE') AS backend,
         EXISTS (
           SELECT FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
         ) AS everyone
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE p.prokind = 'f' AND n.nspname IN ('public','auth','storage')
    AND NOT (n.nspname IN ('auth','storage') AND pg_get_userbyid(p.proowner) IN
      ('supabase_admin','supabase_auth_admin','supabase_storage_admin'))
    AND NOT EXISTS (
      SELECT FROM pg_depend d
      WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e'
    )
), inventory AS (
  SELECT f.*, r.signature, r.allow_anon, r.allow_service,
         f.everyone OR (f.anonymous AND r.allow_anon IS NOT TRUE) AS unexpected,
         coalesce(f.path_setting IN ('search_path=""','search_path=','search_path=pg_catalog'),
                  false) AS safe_path,
         -- Overloads share path checks, never grants.
         bool_or(r.signature IS NOT NULL) OVER (PARTITION BY f.pronamespace, f.proname) AS reviewed_name
  FROM functions f FULL JOIN reviewed r ON f.oid = to_regprocedure(r.signature)
)
SELECT i.*, signature IS NOT NULL AND (
         oid IS NULL OR NOT prosecdef OR NOT safe_path OR everyone OR NOT signed_in
         OR anonymous IS DISTINCT FROM allow_anon OR backend IS DISTINCT FROM allow_service
       ) AS review_mismatch
FROM inventory i
\if :{?anonymous_rpc_replay}
;
\unset anonymous_rpc_replay
\else
)
SELECT count(oid) AS total,
       count(*) FILTER (WHERE anonymous) AS anon_execute,
       count(*) FILTER (WHERE everyone) AS public_execute,
       count(*) FILTER (WHERE signed_in) AS authenticated_execute,
       count(*) FILTER (WHERE unexpected) AS unexpected_execute,
       count(*) FILTER (WHERE review_mismatch) AS reviewed_mismatches,
       count(*) FILTER (WHERE prosecdef AND path_setting IS NULL) AS definer_without_path,
       count(*) FILTER (WHERE prosecdef AND NOT safe_path) AS definer_path_review,
       (SELECT count(*) FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
          AND NOT c.relrowsecurity AND c.relname <> 'spatial_ref_sys'
          AND NOT EXISTS (
            SELECT FROM pg_depend d
            WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e'
          )) AS tables_without_rls,
       jsonb_agg(jsonb_build_object(
         'signature', coalesce(signature, oid::regprocedure::text),
         'present', oid IS NOT NULL, 'prosecdef', prosecdef,
         'search_path', path_setting,
         'PUBLIC', everyone, 'anon', anonymous, 'authenticated', signed_in, 'service_role', backend,
         'unexpected', unexpected, 'review_mismatch', review_mismatch
       ) ORDER BY coalesce(signature, oid::regprocedure::text))
         FILTER (WHERE signature IS NOT NULL OR anonymous OR everyone) AS inventory
FROM exposed_functions;
ROLLBACK;
\endif
