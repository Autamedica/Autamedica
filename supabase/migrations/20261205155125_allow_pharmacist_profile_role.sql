-- Keep the production hotfix reproducible in source control.
-- The deployed constraint expression is read dynamically so this migration
-- preserves all role values already allowed by the baseline while adding
-- the pharmacist profile role required by handle_new_user().

DO $profile_role$
DECLARE
  v_expression text;
BEGIN
  SELECT pg_get_expr(conbin, conrelid)
    INTO v_expression
  FROM pg_constraint
  WHERE conrelid = 'public.profiles'::regclass
    AND conname = 'chk_profiles_role';

  IF v_expression IS NULL THEN
    RAISE EXCEPTION 'Expected constraint chk_profiles_role was not found; refusing an unguarded replacement';
  END IF;

  IF position('pharmacist' in lower(v_expression)) > 0 THEN
    RAISE NOTICE 'chk_profiles_role already allows pharmacist; no change required';
    RETURN;
  END IF;

  ALTER TABLE public.profiles DROP CONSTRAINT chk_profiles_role;
  EXECUTE format(
    'ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_role CHECK ((%s) OR role::text = %L)',
    v_expression,
    'pharmacist'
  );
END
$profile_role$;
