-- Private Farmalink AR presentation crosswalk (Ref #1476, Ref #1427).
-- No rows are loaded by this migration: the authorized 8,732-row master dataset
-- lives outside this public repository and is loaded idempotently by an operator
-- via service_role after migration approval.
-- Access model: RLS enabled + forced, zero public policies, zero grants to
-- PUBLIC/anon/authenticated. Server-side service_role only.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
      CREATE EXTENSION pg_trgm WITH SCHEMA extensions;
    ELSE
      CREATE EXTENSION pg_trgm;
    END IF;
  END IF;
END $$;

SET LOCAL search_path = public, extensions;

CREATE TABLE IF NOT EXISTS public.farmalink_ar_presentations (
  cod_producto text PRIMARY KEY
    CHECK (cod_producto ~ '^[0-9]{5,12}$' AND cod_producto !~ '^0+$'),
  cod_droga text NOT NULL
    CHECK (cod_droga ~ '^[0-9]{5,12}$' AND cod_droga !~ '^0+$'),
  principio_activo text NOT NULL
    CHECK (length(btrim(principio_activo)) > 0),
  marca text,
  presentacion text NOT NULL
    CHECK (length(btrim(presentacion)) > 0),
  laboratorio text,
  estado_match text NOT NULL DEFAULT 'matched'
    CHECK (length(btrim(estado_match)) > 0),
  fuente text NOT NULL
    CHECK (length(btrim(fuente)) > 0),
  catalog_version text NOT NULL
    CHECK (length(btrim(catalog_version)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_farmalink_ar_presentations_principio_trgm
  ON public.farmalink_ar_presentations
  USING gin (principio_activo gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_farmalink_ar_presentations_marca_trgm
  ON public.farmalink_ar_presentations
  USING gin (marca gin_trgm_ops)
  WHERE marca IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_farmalink_ar_presentations_principio_lower
  ON public.farmalink_ar_presentations (lower(principio_activo));

CREATE INDEX IF NOT EXISTS idx_farmalink_ar_presentations_marca_lower
  ON public.farmalink_ar_presentations (lower(marca))
  WHERE marca IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_farmalink_ar_presentations_cod_droga
  ON public.farmalink_ar_presentations (cod_droga);

ALTER TABLE public.farmalink_ar_presentations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmalink_ar_presentations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.farmalink_ar_presentations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.farmalink_ar_presentations TO service_role;

COMMENT ON TABLE public.farmalink_ar_presentations IS
  'Private server-only Farmalink AR presentation crosswalk (cod_producto -> cod_droga). RLS enabled with no client policies and no grants to anon/authenticated; read and maintained exclusively via service_role.';

COMMIT;
