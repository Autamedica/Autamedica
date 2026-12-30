-- Reference PVP for private Farmalink AR presentations (Ref #1488).
-- Nullable on purpose: rows without a verified list price stay NULL and no
-- surface shows a price for them. No rows are loaded by this migration: the
-- authorized master dataset lives outside this public repository and the PVP
-- values are backfilled idempotently by an operator via service_role with
-- scripts/farmalink/load_ar_presentations_pvp.py after migration approval.
-- Access model unchanged: RLS enabled + forced, zero public policies, zero
-- grants to PUBLIC/anon/authenticated (see 20261230010000). This migration
-- touches no policies and no grants.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.farmalink_ar_presentations
  ADD COLUMN IF NOT EXISTS pvp_referencia numeric;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'farmalink_ar_presentations_pvp_referencia_positive'
      AND conrelid = 'public.farmalink_ar_presentations'::regclass
  ) THEN
    ALTER TABLE public.farmalink_ar_presentations
      ADD CONSTRAINT farmalink_ar_presentations_pvp_referencia_positive
      CHECK (pvp_referencia IS NULL OR pvp_referencia > 0);
  END IF;
END $$;

COMMENT ON COLUMN public.farmalink_ar_presentations.pvp_referencia IS
  'Reference list price (PVP, ARS, no coverage) from the private Farmalink AR master. NULL when no verified price exists; never invent a value. Read server-side only via service_role and exposed to authenticated doctors as pvpReferencia.';

COMMIT;
