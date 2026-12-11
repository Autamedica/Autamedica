#!/usr/bin/env python3
"""Generate supabase/migrations/20261210150000_vademecum_publicacion.sql.

Publication is the approval decision for rows admitted to this cohort. Rows without an actual
numeric adult dose remain pending and are not exposed as approved.

The RPC bodies (`_vademecum_resolve_single_token`, `search_vademecum_ingredients`,
`evaluate_treatment_guardia`) are derived programmatically from the base migration
20261202153500 so the only differences are the visibility predicate.

Usage: python3 build_publicacion_migration.py   (idempotent; rewrites the migration file)
"""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BASE = ROOT / "supabase" / "migrations" / "20261202153500_create_clinical_vademecum_guardia.sql"
OUT = ROOT / "supabase" / "migrations" / "20261210150000_vademecum_publicacion.sql"

CURATOR = "Eduardo Marques"
APPROVED_STATUS = "approved_published"
DOSE_SQL_PATTERN = r"[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)"
LEGACY_APPROVALS_WITHOUT_ADULT_DOSE = [
    "DRG-ACIDO-SALICILICO",
    "DRG-ANDEXANET-ALFA",
    "DRG-ARGATROBAN",
    "DRG-BIVALIRUDINA",
    "DRG-DALTEPARINA",
    "DRG-DESIRUDINA",
    "DRG-DIPIRIDAMOL",
    "DRG-ENOXAPARINA",
    "DRG-ESTREPTOCINASA",
    "DRG-ETORICOXIB",
    "DRG-LEPIRUDINA",
    "DRG-PEGLOTICASA",
    "DRG-RASBURICASA",
    "DRG-RETEPLASA",
    "DRG-TENECTEPLASA",
    "DRG-TINZAPARINA",
    "DRG-VORAPAXAR",
]
CATALOG_TABLES = [
    "vademecum_chapters",
    "vademecum_drug_families",
    "vademecum_active_ingredients",
    "vademecum_drug_interactions",
    "vademecum_patient_context_rules",
    "vademecum_adverse_reactions",
    "vademecum_therapeutic_alternatives",
]
# Chapters are NOT published (content of chapters is not touched); the CHECK is widened for consistency.
RPCS = [
    ("_vademecum_resolve_single_token", "text, text, boolean"),
    ("search_vademecum_ingredients", "text, int, boolean"),
    ("evaluate_treatment_guardia", "jsonb, jsonb, jsonb, boolean"),
]
VISIBLE_RE = re.compile(
    r"(?:(\w+)\.)?publication_status = 'approved_published' OR v_allow_unapproved"
)


def extract_function(sql: str, name: str) -> str:
    start = sql.index(f"CREATE OR REPLACE FUNCTION public.{name}(")
    end = sql.index("\n$$;", start) + len("\n$$;")
    return sql[start:end]


def extract_line(sql: str, prefix: str) -> str:
    for line in sql.splitlines():
        if line.startswith(prefix):
            return line
    raise SystemExit(f"missing line: {prefix}")


def transform(name: str, body: str) -> str:
    def repl(m: re.Match) -> str:
        col = f"{m.group(1)}.publication_status" if m.group(1) else "publication_status"
        return f"public._vademecum_row_visible({col}, v_allow_unapproved)"

    out = VISIBLE_RE.sub(repl, body)
    if name == "_vademecum_resolve_single_token":
        old = "IF v_row.publication_status <> 'approved_published' AND NOT p_allow_unapproved THEN"
        assert old in out
        out = out.replace(
            old,
            "IF NOT public._vademecum_row_visible(v_row.publication_status, p_allow_unapproved) THEN",
        )
    left = [l for l in out.splitlines() if "'approved_published'" in l]
    assert not left, (name, left)
    return out


def main() -> int:
    base = BASE.read_text(encoding="utf-8").replace("\r\n", "\n")
    tables_sql = ",\n        ".join(f"'{t}'" for t in CATALOG_TABLES)
    legacy_approval_ids_sql = ", ".join(
        "'" + drug_id.replace("'", "''") + "'"
        for drug_id in LEGACY_APPROVALS_WITHOUT_ADULT_DOSE
    )
    child_updates = f"""-- Recompute child publication from the approved ingredient cohort. This also
-- retracts legacy child approvals that point only to monographs without adult doses.
UPDATE public.vademecum_drug_families
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_drug_interactions
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_patient_context_rules
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_adverse_reactions
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_therapeutic_alternatives
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

WITH RECURSIVE published_family_ids(id, parent_family_id) AS (
    SELECT f.id, f.parent_family_id
    FROM public.vademecum_drug_families f
    WHERE f.id IN (
        SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
        WHERE publication_status = '{APPROVED_STATUS}' AND family_id IS NOT NULL
    )
    UNION
    SELECT parent.id, parent.parent_family_id
    FROM public.vademecum_drug_families parent
    JOIN published_family_ids child ON child.parent_family_id = parent.id
)
UPDATE public.vademecum_drug_families f
SET publication_status = '{APPROVED_STATUS}'
WHERE f.publication_status = 'pending_clinical_approval'
  AND f.validation_status = 'validated'
  AND f.id IN (SELECT id FROM published_family_ids);

UPDATE public.vademecum_drug_interactions
SET publication_status = '{APPROVED_STATUS}'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND drug_a_id IN (
      SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = '{APPROVED_STATUS}'
  )
  AND (
      target_drug_id IN (
          SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = '{APPROVED_STATUS}'
      )
      OR target_family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = '{APPROVED_STATUS}' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_patient_context_rules
SET publication_status = '{APPROVED_STATUS}'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND (
      drug_id IN (
          SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = '{APPROVED_STATUS}'
      )
      OR family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = '{APPROVED_STATUS}' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_adverse_reactions
SET publication_status = '{APPROVED_STATUS}'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND (
      drug_id IN (
          SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = '{APPROVED_STATUS}'
      )
      OR family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = '{APPROVED_STATUS}' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_therapeutic_alternatives
SET publication_status = '{APPROVED_STATUS}'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND problematic_drug_id IN (
      SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = '{APPROVED_STATUS}'
  )
  AND alternative_drug_id IN (
      SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = '{APPROVED_STATUS}'
  );"""
    rpc_blocks = []
    for name, sig in RPCS:
        fn = transform(name, extract_function(base, name))
        rev = extract_line(base, f"REVOKE ALL ON FUNCTION public.{name}(")
        grt = extract_line(base, f"GRANT EXECUTE ON FUNCTION public.{name}(")
        rpc_blocks.append(f"{fn}\n\n{rev}\n{grt}\n")
    rpcs_sql = "\n".join(rpc_blocks)

    sql = f"""-- ============================================================================
-- Migration: 20261210150000_vademecum_publicacion.sql
-- Purpose: publish and approve the curated cohort with numeric adult dosing.
--   * validated monographs with an actual numeric adult dose -> '{APPROVED_STATUS}'
--   * validated child rows linked only to that approved cohort receive the same status
--   * the existing clinical API exposes approved rows to prescribing doctors
-- NOT published: validated monographs without a numeric adult dose (includes the 3 appendix-only:
-- pridopidina, dasabuvir, telaprevir), plus 4 extracted_pending_review monographs,
-- chapters, presentations,
-- patient FAQ rows (each batch is published separately, later).
-- RPC bodies are generated from 20261202153500 by scripts/build_publicacion_migration.py.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 1) Curator credit (data of the state; the app builds the seal from it, not fixed text).
ALTER TABLE public.vademecum_active_ingredients
    ADD COLUMN IF NOT EXISTS curated_by text;

COMMENT ON COLUMN public.vademecum_active_ingredients.curated_by IS
    'Curator credited for the publication cohort; approved_published is the approval state. No license number is stored.';

-- 2) Keep the existing publication status set; no pending-validation state is introduced.
DO $$
DECLARE
    tbl text;
    con record;
    tbls text[] := ARRAY[
        {tables_sql}
    ];
BEGIN
    FOREACH tbl IN ARRAY tbls LOOP
        FOR con IN
            SELECT c.conname
            FROM pg_catalog.pg_constraint c
            WHERE c.conrelid = pg_catalog.to_regclass('public.' || tbl)
              AND c.contype = 'c'
              AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%publication_status%'
        LOOP
            EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, con.conname);
        END LOOP;
        EXECUTE format(
            'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (publication_status IN (%L, %L, %L, %L))',
            tbl,
            'chk_' || tbl || '_publication_status',
            'draft_extracted', 'pending_clinical_approval', 'approved_published', 'archived'
        );
    END LOOP;
END $$;

-- 3) Visibility helper.
CREATE OR REPLACE FUNCTION public._vademecum_row_visible(p_status text, p_allow_unapproved boolean)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
    SELECT p_status = 'approved_published'
        OR COALESCE(p_allow_unapproved, false);
$$;

REVOKE ALL ON FUNCTION public._vademecum_row_visible(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._vademecum_row_visible(text, boolean) TO authenticated, service_role;

-- 4) RLS: approved rows are readable by authenticated catalog consumers; admins may review pending rows.
DO $$
DECLARE
    tbl text;
    tbls text[] := ARRAY[
        {tables_sql}
    ];
BEGIN
    FOREACH tbl IN ARRAY tbls LOOP
        EXECUTE format('DROP POLICY IF EXISTS "%s_select_published_or_admin" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_select_published_or_admin" ON public.%I FOR SELECT TO authenticated USING ((publication_status = ''approved_published'') OR (SELECT public.is_platform_or_org_admin((SELECT auth.uid()))));',
            tbl, tbl
        );
    END LOOP;
END $$;

-- 5) RPCs (derived from 20261202153500; visibility via public._vademecum_row_visible).
{rpcs_sql}
-- 6) Reconcile legacy approvals that do not meet the adult-dose publication gate.
-- Keep approval metadata and notes as history while changing current publication status.
UPDATE public.vademecum_active_ingredients
SET publication_status = 'pending_clinical_approval',
    curated_by = NULL
WHERE publication_status = 'approved_published'
  AND (
      validation_status IS DISTINCT FROM 'validated'
      OR monograph_status IS DISTINCT FROM 'validated_monograph'
      OR guardia_adult_dosing IS NULL
      OR guardia_adult_dosing !~* '{DOSE_SQL_PATTERN}'
  );

-- Publish the complete qualifying cohort, including rows approved before this migration.
UPDATE public.vademecum_active_ingredients
SET publication_status = '{APPROVED_STATUS}',
    curated_by = '{CURATOR}'
WHERE validation_status = 'validated'
  AND monograph_status = 'validated_monograph'
  AND guardia_adult_dosing ~* '{DOSE_SQL_PATTERN}';

-- Child rows: validated and linked to this approved monograph cohort only.
{child_updates}
-- 7) Safety net: require the audited cohort and dose gate.
DO $$
DECLARE
    v_total int;
    v_published int;
    v_pending int;
    v_approved int;
    v_curated int;
BEGIN
    SELECT
        count(*),
        count(*) FILTER (WHERE publication_status = '{APPROVED_STATUS}'),
        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),
        count(*) FILTER (WHERE publication_status = 'approved_published'),
        count(*) FILTER (WHERE curated_by = '{CURATOR}')
    INTO v_total, v_published, v_pending, v_approved, v_curated
    FROM public.vademecum_active_ingredients
    WHERE monograph_status = 'validated_monograph';
    IF v_total <> 335 OR v_published <> 275 OR v_pending <> 60 OR v_approved <> 275 OR v_curated <> 275 THEN
        RAISE EXCEPTION 'vademecum_publicacion: expected total/published/pending/approved/curated=335/275/60/275/275, found %/%/%/%/%',
            v_total, v_published, v_pending, v_approved, v_curated;
    END IF;

    IF (
        SELECT count(*) FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR')
          AND publication_status = 'pending_clinical_approval'
    ) <> 3 OR EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR')
          AND publication_status <> 'pending_clinical_approval'
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: appendix-only monographs must remain pending';
    END IF;

    IF (
        SELECT count(*) FROM public.vademecum_active_ingredients
        WHERE validation_status = 'extracted_pending_review'
          AND publication_status = 'pending_clinical_approval'
    ) <> 4 OR EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE validation_status = 'extracted_pending_review'
          AND id NOT IN ('DRG-CARVEDILOL', 'DRG-DILTIAZEM', 'DRG-EPLERENONA', 'DRG-NITROGLICERINA')
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: all 4 extracted_pending_review monographs must remain pending';
    END IF;

    IF (
        SELECT count(*) FROM public.vademecum_active_ingredients
        WHERE id IN ({legacy_approval_ids_sql})
          AND publication_status = 'pending_clinical_approval'
    ) <> {len(LEGACY_APPROVALS_WITHOUT_ADULT_DOSE)} OR EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE id IN ({legacy_approval_ids_sql})
          AND publication_status <> 'pending_clinical_approval'
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: all 17 legacy approvals without numeric adult doses must be pending';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published'
          AND COALESCE(guardia_adult_dosing, '') !~* '{DOSE_SQL_PATTERN}'
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: approved monographs must have a numeric adult dose and unit';
    END IF;

END $$;

COMMIT;
"""
    OUT.write_text(sql, encoding="utf-8", newline="\n")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(sql.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
