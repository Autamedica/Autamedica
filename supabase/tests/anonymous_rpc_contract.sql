-- #1051. Disposable migration replay only. No database contents in failures.
BEGIN;
SET LOCAL search_path = pg_catalog, public;

-- Exact identities, including argument types. Rationale and review cadence in
-- docs/security/rpc-anon-1051.md. No grant to the PUBLIC pseudorole is allowed.
CREATE TEMP VIEW guest_rpc_allowlist AS
SELECT unnest(ARRAY[
  'public.create_pharmacy_consultation_request(uuid,text,text,text,text,text,text)'::regprocedure,
  'public.get_pharmacy_consultation_request_status(uuid)'::regprocedure,
  'public.cancel_pharmacy_consultation_request(uuid,text)'::regprocedure,
  'public.get_country_on_duty_capacity(text)'::regprocedure
])::oid AS oid;

CREATE TEMP VIEW exposed_functions AS
SELECT p.oid, p.prosecdef, p.proconfig, p.prorettype,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anonymous,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS signed_in,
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
  );

CREATE TEMP VIEW unexpected_rpc AS
SELECT f.oid FROM exposed_functions f
WHERE f.everyone OR (f.anonymous AND NOT EXISTS (
  SELECT FROM guest_rpc_allowlist a WHERE a.oid = f.oid
));

SELECT count(*) AS total, count(*) FILTER (WHERE anonymous) AS anon_execute,
       count(*) FILTER (WHERE signed_in) AS authenticated_execute,
       count(*) FILTER (WHERE prosecdef AND NOT coalesce(proconfig &&
         ARRAY['search_path=""','search_path=','search_path=pg_catalog'],false)) AS definer_path_review
FROM exposed_functions;

DO $guard$
DECLARE
  unexpected text;
BEGIN
  SELECT string_agg(oid::regprocedure::text, ', ') INTO unexpected FROM unexpected_rpc;
  IF unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected anonymous or PUBLIC EXECUTE on %', unexpected;
  END IF;
  IF EXISTS (
    SELECT FROM guest_rpc_allowlist a LEFT JOIN exposed_functions f USING (oid)
    WHERE f.oid IS NULL OR NOT f.anonymous OR NOT f.signed_in
       OR NOT has_function_privilege('service_role', f.oid, 'EXECUTE')
  ) THEN RAISE EXCEPTION 'Guest RPC unavailable'; END IF;

  IF EXISTS (
    SELECT FROM exposed_functions f JOIN pg_proc p USING (oid)
    WHERE p.pronamespace='public'::regnamespace
      AND (f.anonymous OR p.proname IN (
        'take_triage_case','revoke_medical_record_authorization','get_or_create_p2p_chat_session',
        'search_doctor_eligible_patients','is_clinically_approved_doctor','doctor_has_patient_read_access',
        'has_clinical_legacy_patient_read_grant','is_clinically_authorized_doctor_read',
        'is_clinically_authorized_doctor_read_for_patient'
      ))
      AND f.prosecdef AND NOT coalesce(f.proconfig &&
        ARRAY['search_path=""','search_path=','search_path=pg_catalog'], false)
  ) THEN RAISE EXCEPTION 'Unsafe search_path on reviewed RPC'; END IF;

  IF EXISTS (
    SELECT FROM exposed_functions f WHERE f.prosecdef
      AND NOT EXISTS (SELECT FROM unnest(f.proconfig) c WHERE c LIKE 'search_path=%')
  ) THEN RAISE EXCEPTION 'SECURITY DEFINER without fixed search_path'; END IF;

  IF EXISTS (
    SELECT FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
      AND NOT c.relrowsecurity AND c.relname <> 'spatial_ref_sys'
      AND NOT EXISTS (
        SELECT FROM pg_depend d
        WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e'
      )
  ) THEN RAISE EXCEPTION 'Application table without RLS'; END IF;

  IF EXISTS (
    SELECT FROM pg_class c WHERE c.relnamespace='public'::regnamespace
      AND c.relkind='v' AND NOT coalesce('security_invoker=true'=ANY(c.reloptions),false)
      AND NOT EXISTS (
        SELECT FROM pg_depend d
        WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e'
      )
  ) THEN RAISE EXCEPTION 'Application view without security_invoker'; END IF;

  IF EXISTS (
    SELECT FROM pg_class c
    WHERE c.relnamespace='public'::regnamespace
      AND c.relname IN ('pharmacy_consultation_requests','pharmacy_dispatch_requests',
        'patients','profiles','doctors','medical_record_authorizations','appointments',
        'conversation_sessions','conversation_events','doctor_patient','patient_care_team',
        'clinical_case_states','patient_private_identities','dispatch_offers','doctor_duty_status')
      AND (has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE')
        OR has_table_privilege('anon', c.oid, 'DELETE'))
  ) THEN RAISE EXCEPTION 'Anonymous direct access to protected relations'; END IF;
END;
$guard$;

-- Include every CRUD operation even when there is no policy. A restrictive
-- policy by itself never grants a row. Report only aggregate policy counts.
WITH matrix AS (
  SELECT c.oid, op.priv, actor.name, has_table_privilege(actor.name,c.oid,op.priv) AS granted,
    coalesce(bool_or(pol.polpermissive), false) AS permissive,
    coalesce(bool_or(NOT pol.polpermissive), false) AS restrictive
  FROM pg_class c
  CROSS JOIN (VALUES ('r','SELECT'),('a','INSERT'),('w','UPDATE'),('d','DELETE')) op(cmd,priv)
  CROSS JOIN (VALUES ('anon'::name),('authenticated'::name),('service_role'::name)) actor(name)
  LEFT JOIN pg_policy pol ON pol.polrelid=c.oid AND pol.polcmd::text IN ('*',op.cmd)
    AND (0=ANY(pol.polroles) OR actor.name::regrole=ANY(pol.polroles))
  WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p')
    AND c.relname <> 'spatial_ref_sys'
  GROUP BY c.oid, op.priv, actor.name
)
SELECT name, priv, count(*) AS tables, count(*) FILTER (WHERE granted) AS granted,
       count(*) FILTER (WHERE granted AND permissive) AS policy_candidates,
       count(*) FILTER (WHERE restrictive) AS restricted
FROM matrix GROUP BY name, priv ORDER BY name, priv;

-- Exercise the detector with another overload. Check implicit defaults first,
-- then deliberately add direct and inherited grants inside a savepoint.
SAVEPOINT canary;
CREATE FUNCTION public.get_country_on_duty_capacity(uuid) RETURNS integer
LANGUAGE sql AS 'SELECT 0';
DO $probe$
DECLARE
  target oid := 'public.get_country_on_duty_capacity(uuid)'::regprocedure;
BEGIN
  IF has_function_privilege('anon',target,'EXECUTE') THEN
    RAISE EXCEPTION 'Unsafe default function privileges';
  END IF;
  GRANT EXECUTE ON FUNCTION public.get_country_on_duty_capacity(uuid) TO anon;
  IF NOT EXISTS (SELECT FROM unexpected_rpc WHERE oid=target) THEN
    RAISE EXCEPTION 'Detector missed explicit anon grant';
  END IF;
  REVOKE EXECUTE ON FUNCTION public.get_country_on_duty_capacity(uuid) FROM anon;
  GRANT EXECUTE ON FUNCTION public.get_country_on_duty_capacity(uuid) TO PUBLIC;
  IF NOT EXISTS (SELECT FROM unexpected_rpc WHERE oid=target) THEN
    RAISE EXCEPTION 'Detector missed PUBLIC grant';
  END IF;
END;
$probe$;
ROLLBACK TO canary;

SET LOCAL ROLE anon;
DO $denied$
DECLARE
  target regprocedure;
  args text;
  name text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'public.is_clinically_approved_doctor()', 'public.is_clinically_authorized_doctor_read()',
    'public.is_clinically_authorized_doctor_read_for_patient(uuid)',
    'public.doctor_has_patient_read_access(uuid)', 'public.has_clinical_legacy_patient_read_grant(uuid)',
    'public.search_doctor_eligible_patients(text,integer,text,uuid,uuid)',
    'public.take_triage_case(uuid)', 'public.get_or_create_p2p_chat_session(uuid,uuid,text)',
    'public.revoke_medical_record_authorization(uuid)', 'public.mark_overdue_screenings()',
    'public.find_nearby_health_centers(double precision,double precision,double precision,integer)',
    'public.format_user_id(bigint,text)', 'public.generate_external_id(text)',
    'public.select_primary_role_for_profile(uuid)', 'public.get_recommended_screenings(uuid,boolean)',
    'public.sync_community_comment_reactions(uuid)', 'public.sync_community_group_counts(uuid)',
    'public.sync_community_post_comments(uuid)', 'public.sync_community_post_reactions(uuid)',
    'public._vademecum_norm(text)', 'public._vademecum_strip_dosage(text)'
  ]::regprocedure[] LOOP
    SELECT p.proname, (SELECT string_agg(format('NULL::%s', t::regtype), ', ' ORDER BY i)
                       FROM unnest(p.proargtypes) WITH ORDINALITY a(t,i))
      INTO name, args FROM pg_proc p WHERE p.oid=target;
    BEGIN
      EXECUTE format('SELECT public.%I(%s)',name,args);
      RAISE EXCEPTION 'anon executed %',target;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
END;
$denied$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $unlinked$
DECLARE
  subject uuid := gen_random_uuid();
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',subject)::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claim.sub',subject::text,true);
  IF public.is_clinically_approved_doctor()
     OR public.is_clinically_authorized_doctor_read()
     OR public.is_clinically_authorized_doctor_read_for_patient(subject)
     OR public.doctor_has_patient_read_access(subject)
     OR public.has_clinical_legacy_patient_read_grant(subject)
     OR public.revoke_medical_record_authorization(subject)
     OR EXISTS (SELECT FROM public.search_doctor_eligible_patients()) THEN
    RAISE EXCEPTION 'Unlinked subject got clinical access';
  END IF;
  BEGIN
    PERFORM public.get_or_create_p2p_chat_session(subject, subject);
    RAISE EXCEPTION 'Unlinked chat accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.take_triage_case(subject);
    RAISE EXCEPTION 'Unlinked triage accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$unlinked$;
ROLLBACK;
