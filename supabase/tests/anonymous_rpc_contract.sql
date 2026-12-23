-- #1051. Disposable migration replay only. No database contents in failures.
-- Run the standalone read-only report first, outside the fixture transaction.
\ir anonymous_rpc_inventory.sql

BEGIN;
SET LOCAL search_path = pg_catalog, public;

-- Use the same role matrix and catalog filters as the read-only snapshot.
\set anonymous_rpc_replay on
\ir anonymous_rpc_inventory.sql

CREATE TEMP VIEW unexpected_rpc AS
SELECT oid FROM exposed_functions WHERE unexpected;

DO $guard$
DECLARE
  unexpected text;
BEGIN
  SELECT string_agg(oid::regprocedure::text, ', ') INTO unexpected FROM unexpected_rpc;
  IF unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected anonymous or PUBLIC EXECUTE on %', unexpected;
  END IF;
  SELECT string_agg(signature, ', ' ORDER BY signature) INTO unexpected
  FROM exposed_functions WHERE review_mismatch;
  IF unexpected IS NOT NULL THEN
    RAISE EXCEPTION 'Missing reviewed definer or incorrect EXECUTE/search_path on %', unexpected;
  END IF;

  IF EXISTS (
    SELECT FROM exposed_functions WHERE reviewed_name AND prosecdef AND NOT safe_path
  ) THEN RAISE EXCEPTION 'Unsafe search_path on reviewed RPC overload'; END IF;

  IF EXISTS (
    SELECT FROM exposed_functions WHERE prosecdef AND path_setting IS NULL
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
        'clinical_case_states','patient_private_identities','dispatch_offers','doctor_duty_status',
        'patient_screenings','user_roles')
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
  IF NOT EXISTS (SELECT FROM exposed_functions WHERE oid=target AND reviewed_name AND signature IS NULL) THEN
    RAISE EXCEPTION 'Overload did not inherit only the search_path check';
  END IF;
  GRANT EXECUTE ON FUNCTION public.get_country_on_duty_capacity(uuid) TO anon;
  IF NOT EXISTS (SELECT FROM unexpected_rpc WHERE oid=target) THEN
    RAISE EXCEPTION 'Detector missed explicit anon grant';
  END IF;
  -- Keep the OID and grant, but exercise a name absent from the review.
  ALTER FUNCTION public.get_country_on_duty_capacity(uuid) RENAME TO rpc_1051_probe;
  IF NOT EXISTS (SELECT FROM unexpected_rpc WHERE oid=target) THEN
    RAISE EXCEPTION 'Detector missed anon grant outside reviewed names';
  END IF;
  REVOKE EXECUTE ON FUNCTION public.rpc_1051_probe(uuid) FROM anon;
  GRANT EXECUTE ON FUNCTION public.rpc_1051_probe(uuid) TO PUBLIC;
  IF NOT EXISTS (SELECT FROM unexpected_rpc WHERE oid=target) THEN
    RAISE EXCEPTION 'Detector missed PUBLIC grant';
  END IF;
  GRANT EXECUTE ON FUNCTION public.get_country_on_duty_capacity(text) TO PUBLIC;
  IF NOT EXISTS (SELECT FROM unexpected_rpc
                 WHERE oid='public.get_country_on_duty_capacity(text)'::regprocedure) THEN
    RAISE EXCEPTION 'Guest allowlist masked a PUBLIC grant';
  END IF;
END;
$probe$;
ROLLBACK TO canary;

DO $denied$
DECLARE
  targets regprocedure[];
  target regprocedure;
  args text;
  name text;
BEGIN
  SELECT array_agg(oid::regprocedure) INTO targets FROM exposed_functions WHERE NOT allow_anon;
  targets := targets || ARRAY[
    'public.mark_overdue_screenings()',
    'public.find_nearby_health_centers(double precision,double precision,double precision,integer)',
    'public.format_user_id(bigint,text)', 'public.generate_external_id(text)',
    'public.select_primary_role_for_profile(uuid)', 'public.get_recommended_screenings(uuid,boolean)',
    'public.sync_community_comment_reactions(uuid)', 'public.sync_community_group_counts(uuid)',
    'public.sync_community_post_comments(uuid)', 'public.sync_community_post_reactions(uuid)',
    'public._vademecum_norm(text)', 'public._vademecum_strip_dosage(text)'
  ]::regprocedure[];
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  FOREACH target IN ARRAY targets LOOP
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

DO $unlinked$
DECLARE
  target_id uuid := gen_random_uuid();
  actor text;
  subject uuid;
BEGIN
  -- A role with EXECUTE still needs a subject and a clinical relationship.
  FOR actor, subject IN VALUES
    ('authenticated', target_id), ('authenticated', NULL::uuid), ('service_role', NULL::uuid)
  LOOP
    EXECUTE format('SET LOCAL ROLE %I', actor);
    PERFORM set_config('request.jwt.claim.role',actor,true);
    PERFORM set_config('request.jwt.claim.sub',coalesce(subject::text,''),true);
    PERFORM set_config('request.jwt.claims',
      jsonb_strip_nulls(jsonb_build_object('role',actor,'sub',subject))::text,true);
    IF auth.uid() IS DISTINCT FROM subject OR auth.role() IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'Invalid clinical test context for %', actor;
    END IF;
    IF public.is_clinically_approved_doctor() IS DISTINCT FROM false
       OR public.is_clinically_authorized_doctor_read() IS DISTINCT FROM false
       OR public.is_clinically_authorized_doctor_read_for_patient(target_id) IS DISTINCT FROM false
       OR public.doctor_has_patient_read_access(target_id) IS DISTINCT FROM false
       OR public.has_clinical_legacy_patient_read_grant(target_id) IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Clinical predicate did not deny access for %', actor;
    END IF;
    -- Only the five predicates above grant EXECUTE to service_role.
    IF actor = 'service_role' THEN CONTINUE; END IF;
    IF EXISTS (SELECT FROM public.search_doctor_eligible_patients()) THEN
      RAISE EXCEPTION 'Patient search returned rows without a linked subject';
    END IF;
    IF subject IS NULL THEN
      BEGIN
        PERFORM public.revoke_medical_record_authorization(target_id);
        RAISE EXCEPTION 'Revocation accepted a missing subject';
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
    ELSIF public.revoke_medical_record_authorization(target_id) IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Unlinked subject revoked an authorization';
    END IF;
    BEGIN
      PERFORM public.get_or_create_p2p_chat_session(target_id, target_id);
      RAISE EXCEPTION 'Chat accepted a missing or unlinked subject';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM public.take_triage_case(target_id);
      RAISE EXCEPTION 'Triage accepted a missing or unlinked subject';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
END;
$unlinked$;
ROLLBACK;
