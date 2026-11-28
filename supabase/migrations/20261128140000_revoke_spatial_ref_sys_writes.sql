BEGIN;

-- Revoke exposed write privileges on PostGIS internal spatial_ref_sys from
-- browser roles without altering table ownership or forcing RLS on a PostGIS table.
DO $$
BEGIN
  IF to_regclass('public.spatial_ref_sys') IS NOT NULL THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.spatial_ref_sys FROM PUBLIC, anon, authenticated';
  END IF;
END;
$$;

COMMIT;
