#!/usr/bin/env python3
"""
PR 1 — PK Engine (multi-family pk_classifier_families + interaction_trigger non-drugs)
and Top-315 blocker adult dosing unlock.

Generates:
- Updated data/clinical-vademecum/tables/active_ingredients.json
- Regenerated supabase/seed_clinical_vademecum.sql, master_inventory.json, MASTER_INVENTORY.md
- Deterministic idempotent SQL migration:
  supabase/migrations/20261212150000_vademecum_pk_engine_and_blockers.sql
- Audit reports:
  data/clinical-vademecum/chapters/PR1-PK-ENGINE-UNLOCK.audit.json
  data/clinical-vademecum/chapters/PUBLICACION.audit.json
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPTS_DIR.parent
TABLES_DIR = DATA_DIR / "tables"
CHAPTERS_DIR = DATA_DIR / "chapters"
ROOT_DIR = DATA_DIR.parent.parent
PUB_BASE_MIGRATION = ROOT_DIR / "supabase" / "migrations" / "20261210150000_vademecum_publicacion.sql"
MIGRATION_PATH = (
    ROOT_DIR
    / "supabase"
    / "migrations"
    / "20261212150000_vademecum_pk_engine_and_blockers.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import validate_vademecum as vv  # noqa: E402
from pr1_pk_engine_data import (  # noqa: E402
    BLOCKER_DOSING_UPDATES,
    INTERACTION_TRIGGERS,
    PK_CLASSIFIER_ASSIGNMENTS,
)

DOSE_SQL_PATTERN = (
    r"[0-9]+([.,][0-9]+)?[[:space:]]*"
    r"(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)"
    r"([^[:alpha:]]|$)"
)
CURATOR = "Eduardo Marques"
REMAINING_LEGACY_15_IDS = [
    "DRG-ACIDO-SALICILICO",
    "DRG-ANDEXANET-ALFA",
    "DRG-ARGATROBAN",
    "DRG-BIVALIRUDINA",
    "DRG-DALTEPARINA",
    "DRG-DESIRUDINA",
    "DRG-DIPIRIDAMOL",
    "DRG-ESTREPTOCINASA",
    "DRG-LEPIRUDINA",
    "DRG-PEGLOTICASA",
    "DRG-RASBURICASA",
    "DRG-RETEPLASA",
    "DRG-TENECTEPLASA",
    "DRG-TINZAPARINA",
    "DRG-VORAPAXAR",
]


def _extract_function(sql: str, name: str) -> str:
    start = sql.index(f"CREATE OR REPLACE FUNCTION public.{name}(")
    end = sql.index("\n$$;", start) + len("\n$$;")
    return sql[start:end]


def _build_updated_rpcs() -> str:
    base = PUB_BASE_MIGRATION.read_text(encoding="utf-8").replace("\r\n", "\n")

    # 1) _vademecum_resolve_single_token: resolve interaction_trigger as resolved_validated when visible
    fn_resolve = _extract_function(base, "_vademecum_resolve_single_token")
    old_order_1 = "ORDER BY (ing.monograph_status = 'validated_monograph') DESC, ing.id ASC"
    new_order_1 = "ORDER BY (ing.monograph_status = 'validated_monograph') DESC, (ing.monograph_status = 'interaction_trigger') DESC, ing.id ASC"
    assert old_order_1 in fn_resolve
    fn_resolve = fn_resolve.replace(old_order_1, new_order_1, 1)

    old_order_2 = "            (ing.monograph_status = 'validated_monograph') DESC,"
    new_order_2 = "            (ing.monograph_status = 'validated_monograph') DESC,\n            (ing.monograph_status = 'interaction_trigger') DESC,"
    assert old_order_2 in fn_resolve
    fn_resolve = fn_resolve.replace(old_order_2, new_order_2, 1)

    old_state = "    ELSIF v_row.monograph_status <> 'validated_monograph' THEN\n        resolution_state := 'stub_from_cross_reference';"
    new_state = "    ELSIF v_row.monograph_status NOT IN ('validated_monograph', 'interaction_trigger') THEN\n        resolution_state := 'stub_from_cross_reference';"
    assert old_state in fn_resolve
    fn_resolve = fn_resolve.replace(old_state, new_state, 1)

    # 2) search_vademecum_ingredients: exclude interaction_trigger non-drugs from prescribable search
    fn_search = _extract_function(base, "search_vademecum_ingredients")
    old_where = "    WHERE (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))\n      AND ("
    new_where = "    WHERE (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))\n      AND ing.monograph_status <> 'interaction_trigger'\n      AND ("
    assert old_where in fn_search
    fn_search = fn_search.replace(old_where, new_where, 1)

    # 3) evaluate_treatment_guardia: union therapeutic family_id ancestors + pk_classifier_families ancestors
    fn_eval = _extract_function(base, "evaluate_treatment_guardia")
    old_regimen_eval = """    regimen_eval AS (
        SELECT
            et.regimen_role || ':' || et.slot_index::text || ':' || COALESCE(et.matched_id, et.raw_name) AS slot_key,
            et.*,
            COALESCE(rfa.ancestors, '{}'::text[]) AS family_ancestors,
            ing.guardia_priority,
            ing.guardia_adult_dosing,
            ing.renal_adjustment_summary,
            ing.hepatic_adjustment_summary,
            ing.pregnancy_lactation_summary
        FROM expanded_tokens et
        LEFT JOIN recursive_family_ancestors rfa ON rfa.root_family_id = et.family_id
        LEFT JOIN public.vademecum_active_ingredients ing
               ON ing.id = et.matched_id
              AND (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))
    ),"""
    new_regimen_eval = """    regimen_eval AS (
        SELECT
            et.regimen_role || ':' || et.slot_index::text || ':' || COALESCE(et.matched_id, et.raw_name) AS slot_key,
            et.*,
            COALESCE((
                SELECT array_agg(DISTINCT anc)
                FROM (
                    SELECT unnest(rfa.ancestors) AS anc
                    FROM recursive_family_ancestors rfa
                    WHERE rfa.root_family_id = et.family_id
                    UNION
                    SELECT unnest(rfa_pk.ancestors) AS anc
                    FROM unnest(COALESCE(ing.pk_classifier_families, '{}'::text[])) AS pk_fid
                    JOIN recursive_family_ancestors rfa_pk
                      ON rfa_pk.root_family_id = pk_fid
                ) all_anc
            ), '{}'::text[]) AS family_ancestors,
            ing.guardia_priority,
            ing.guardia_adult_dosing,
            ing.renal_adjustment_summary,
            ing.hepatic_adjustment_summary,
            ing.pregnancy_lactation_summary
        FROM expanded_tokens et
        LEFT JOIN public.vademecum_active_ingredients ing
               ON ing.id = et.matched_id
              AND (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))
    ),"""
    assert old_regimen_eval in fn_eval, "regimen_eval block not found in 20261210150000"
    fn_eval = fn_eval.replace(old_regimen_eval, new_regimen_eval, 1)

    return "\n\n".join([
        fn_resolve,
        "REVOKE ALL ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) FROM PUBLIC, anon;",
        "GRANT EXECUTE ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) TO authenticated, service_role;",
        fn_search,
        "REVOKE ALL ON FUNCTION public.search_vademecum_ingredients(text, int, boolean) FROM PUBLIC, anon;",
        "GRANT EXECUTE ON FUNCTION public.search_vademecum_ingredients(text, int, boolean) TO authenticated, service_role;",
        fn_eval,
        "REVOKE ALL ON FUNCTION public.evaluate_treatment_guardia(jsonb, jsonb, jsonb, boolean) FROM PUBLIC, anon;",
        "GRANT EXECUTE ON FUNCTION public.evaluate_treatment_guardia(jsonb, jsonb, jsonb, boolean) TO authenticated, service_role;",
    ])


def _ing_hash(row: dict) -> str:
    return vv.compute_content_hash({
        "inn_es": row["inn_es"],
        "dcb_pt": row.get("dcb_pt"),
        "family": row.get("family_id"),
        "pk_fams": row.get("pk_classifier_families") or [],
        "status": row["monograph_status"],
        "moa": row["mechanism_of_action"],
        "dosing": row.get("guardia_adult_dosing"),
        "renal": row["renal_adjustment_summary"],
        "hep": row["hepatic_adjustment_summary"],
        "preg": row["pregnancy_lactation_summary"],
        "val": row["validation_status"],
    })


def _published_family_cte(cte_name: str = "published_family_ids") -> list[str]:
    return [
        f"WITH RECURSIVE {cte_name}(id, parent_family_id) AS (",
        "    SELECT f.id, f.parent_family_id",
        "    FROM public.vademecum_drug_families f",
        "    WHERE f.id IN (",
        "        SELECT DISTINCT family_id FROM public.vademecum_active_ingredients",
        "        WHERE publication_status = 'approved_published' AND family_id IS NOT NULL",
        "        UNION",
        "        SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))",
        "        FROM public.vademecum_active_ingredients",
        "        WHERE publication_status = 'approved_published'",
        "    )",
        "    UNION",
        "    SELECT parent.id, parent.parent_family_id",
        "    FROM public.vademecum_drug_families parent",
        f"    JOIN {cte_name} child ON child.parent_family_id = parent.id",
        ")",
    ]


def main() -> int:
    ing_path = TABLES_DIR / "active_ingredients.json"
    int_path = TABLES_DIR / "interactions.json"
    fam_path = TABLES_DIR / "families.json"
    pub_audit_path = CHAPTERS_DIR / "PUBLICACION.audit.json"

    ingredients: list[dict] = json.loads(ing_path.read_text(encoding="utf-8"))
    interactions: list[dict] = json.loads(int_path.read_text(encoding="utf-8"))
    families: list[dict] = json.loads(fam_path.read_text(encoding="utf-8"))
    pub_before = json.loads(pub_audit_path.read_text(encoding="utf-8"))
    pub_before_set = set(pub_before["published_drug_ids"])

    by_id = {r["id"]: r for r in ingredients}

    # Ensure every ingredient has pk_classifier_families normalized
    for r in ingredients:
        if "pk_classifier_families" not in r or r["pk_classifier_families"] is None:
            r["pk_classifier_families"] = []

    # 1A) Assign verified pk_classifier_families
    for did, meta in PK_CLASSIFIER_ASSIGNMENTS.items():
        if did not in by_id:
            raise KeyError(f"Unknown drug_id in PK_CLASSIFIER_ASSIGNMENTS: {did}")
        by_id[did]["pk_classifier_families"] = list(meta["pk_classifier_families"])

    # 1B) Mark non-prescribable triggers (no fabricated dosing)
    for trig in INTERACTION_TRIGGERS:
        did = trig["drug_id"]
        row = by_id[did]
        row["monograph_status"] = "interaction_trigger"
        row["validation_status"] = "validated"
        row["guardia_adult_dosing"] = None
        row["dosing_source"] = None
        row["pk_classifier_families"] = list(trig["pk_classifier_families"])

    # 1C) Apply verified adult dosing to the 15 blockers (never overwrite numeric Goodman 14e dose)
    for upd in BLOCKER_DOSING_UPDATES:
        did = upd["drug_id"]
        row = by_id[did]
        existing = (row.get("guardia_adult_dosing") or "").strip()
        if existing and vv.has_actual_adult_dose(existing):
            raise RuntimeError(f"Refusing to overwrite existing numeric dose on {did}: {existing}")
        if existing and not upd["allow_replace_descriptive"]:
            raise RuntimeError(f"Unexpected existing non-null dosing on {did}: {existing}")
        row["guardia_adult_dosing"] = upd["guardia_adult_dosing"]
        row["dosing_source"] = upd["dosing_source"]

    ing_path.write_text(json.dumps(ingredients, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Validate dataset and regenerate seed_clinical_vademecum.sql + master_inventory
    vv.ROOT = ROOT_DIR
    vv.DATA_DIR = DATA_DIR
    vv.TABLES_DIR = TABLES_DIR
    vv.SEED_SQL = ROOT_DIR / "supabase" / "seed_clinical_vademecum.sql"
    vv.INVENTORY_JSON = DATA_DIR / "master_inventory.json"
    vv.INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"
    rc = vv.validate_and_export()
    if rc != 0:
        return rc

    # Compute exact before/after published cohorts and unlocked alerts
    published_ids = sorted(
        r["id"]
        for r in ingredients
        if r["validation_status"] == "validated"
        and (
            (r["monograph_status"] == "validated_monograph" and vv.has_actual_adult_dose(r.get("guardia_adult_dosing")))
            or r["monograph_status"] == "interaction_trigger"
        )
    )
    pub_after_set = set(published_ids)
    pending_ids = sorted(r["id"] for r in ingredients if r["id"] not in pub_after_set)

    # Family ancestry helper for exact interaction audit
    parent_by_fam = {f["id"]: f.get("parent_family_id") for f in families}

    def _ancestors_for(row: dict, use_pk: bool) -> set[str]:
        seeds = set()
        if row.get("family_id"):
            seeds.add(row["family_id"])
        if use_pk:
            seeds.update(row.get("pk_classifier_families") or [])
        out: set[str] = set()
        stack = list(seeds)
        while stack:
            cur = stack.pop()
            if cur in out:
                continue
            out.add(cur)
            p = parent_by_fam.get(cur)
            if p:
                stack.append(p)
        return out

    fams_before: set[str] = set()
    for did in pub_before_set:
        fams_before |= _ancestors_for(by_id[did], use_pk=False)
    fams_after: set[str] = set()
    for did in pub_after_set:
        fams_after |= _ancestors_for(by_id[did], use_pk=True)

    def _int_active(it: dict, pub_drugs: set[str], pub_fams: set[str]) -> bool:
        if it.get("validation_status") != "validated":
            return False
        if it.get("drug_a_id") not in pub_drugs:
            return False
        if it.get("target_type") == "drug":
            return it.get("target_drug_id") in pub_drugs
        return it.get("target_family_id") in pub_fams

    unlocked_interactions: list[dict] = []
    for it in interactions:
        was = _int_active(it, pub_before_set, fams_before)
        now = _int_active(it, pub_after_set, fams_after)
        if not was and now:
            unlocked_interactions.append({
                "id": it["id"],
                "drug_a_id": it["drug_a_id"],
                "target": it.get("target_drug_id") or it.get("target_family_id"),
                "target_type": it["target_type"],
                "severity_tier": it["severity_tier"],
                "source_chapter_id": it["source_chapter_id"],
            })

    # Also compute newly activated class-family crossings (e.g. FAM-INDUCTORES-FUERTES-CYP gained rifampicina/fenitoina/fenobarbital)
    fam_members_before: dict[str, list[str]] = {}
    fam_members_after: dict[str, list[str]] = {}
    for fid in ("FAM-INHIBIDORES-CYP3A4", "FAM-INDUCTORES-FUERTES-CYP", "FAM-INHIBIDORES-PGP", "FAM-CATIONES-ANTIACIDOS"):
        fam_members_before[fid] = sorted(
            did for did in pub_before_set if fid in _ancestors_for(by_id[did], use_pk=False)
        )
        fam_members_after[fid] = sorted(
            did for did in pub_after_set if fid in _ancestors_for(by_id[did], use_pk=True)
        )

    # Build deterministic idempotent SQL migration
    rpcs_sql = _build_updated_rpcs()
    sql: list[str] = [
        "-- ============================================================================",
        "-- Migration: 20261212150000_vademecum_pk_engine_and_blockers.sql",
        "-- Purpose (PR 1 — PK Engine + Blocker Unlock):",
        "--   1A) Add pk_classifier_families text[] on vademecum_active_ingredients with GIN",
        "--       index and populate verified strong CYP3A4 inhibitors, P-gp inhibitors,",
        "--       and strong CYP inducers (Goodman 14e Appendix II pp. 2977-2980 & Cap. 20 p. 708).",
        "--   1B) Add 'interaction_trigger' monograph_status for non-prescribable triggers",
        "--       (DRG-ETANOL, DRG-JUGO-TORONJA) with strict NULL-dosing check so the numeric",
        "--       adult dosing gate for validated_monograph drugs remains untouched.",
        "--   1C) Populate verified adult dosing (openFDA / ANVISA bula) for 15 Top-315",
        "--       blockers (DRG-FENITOINA, DRG-KETOCONAZOL, DRG-HIDROXIDO-AL-MG, DRG-ETORICOXIB,",
        "--       DRG-FENOBARBITAL, DRG-VARDENAFIL, DRG-TADALAFILO, DRG-CLORURO-POTASIO,",
        "--       DRG-PREGABALINA, DRG-AMLODIPINO, DRG-ENOXAPARINA, DRG-NISTATINA,",
        "--       DRG-N-ACETILCISTEINA, DRG-FINASTERIDA, DRG-PRAMIPEXOL).",
        "--   1D) Update _vademecum_resolve_single_token, search_vademecum_ingredients, and",
        "--       evaluate_treatment_guardia to support pk_classifier_families and",
        "--       interaction_trigger, publish the newly eligible cohort (282 -> 299),",
        "--       recompute child publication, and enforce zero orphan target families.",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 1) Add pk_classifier_families text[] column and GIN index.",
        "ALTER TABLE public.vademecum_active_ingredients",
        "    ADD COLUMN IF NOT EXISTS pk_classifier_families text[] NOT NULL DEFAULT '{}'::text[];",
        "",
        "CREATE INDEX IF NOT EXISTS idx_vademecum_ingredients_pk_classifier_families",
        "    ON public.vademecum_active_ingredients USING gin (pk_classifier_families);",
        "",
        "-- 2) Widen monograph_status check to include 'interaction_trigger' and enforce NULL dosing on triggers.",
        "DO $$",
        "DECLARE",
        "    con record;",
        "BEGIN",
        "    FOR con IN",
        "        SELECT c.conname",
        "        FROM pg_catalog.pg_constraint c",
        "        WHERE c.conrelid = 'public.vademecum_active_ingredients'::regclass",
        "          AND c.contype = 'c'",
        "          AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%monograph_status%'",
        "    LOOP",
        "        EXECUTE format('ALTER TABLE public.vademecum_active_ingredients DROP CONSTRAINT %I', con.conname);",
        "    END LOOP;",
        "END $$;",
        "",
        "ALTER TABLE public.vademecum_active_ingredients",
        "    ADD CONSTRAINT chk_vademecum_active_ingredients_monograph_status",
        "    CHECK (monograph_status IN ('validated_monograph', 'stub_from_cross_reference', 'interaction_trigger'));",
        "",
        "ALTER TABLE public.vademecum_active_ingredients",
        "    DROP CONSTRAINT IF EXISTS chk_vademecum_interaction_trigger_no_dosing;",
        "",
        "ALTER TABLE public.vademecum_active_ingredients",
        "    ADD CONSTRAINT chk_vademecum_interaction_trigger_no_dosing",
        "    CHECK (",
        "        monograph_status <> 'interaction_trigger'",
        "        OR (NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND dosing_source IS NULL)",
        "    );",
        "",
        "-- 3) Assign verified pk_classifier_families (Goodman 14e Appendix II pp. 2977-2980 & Cap. 20 p. 708).",
    ]

    for did, meta in PK_CLASSIFIER_ASSIGNMENTS.items():
        row = by_id[did]
        nh = _ing_hash(row)
        sql.append(
            f"-- {did} | {meta['source_ref']}"
        )
        sql.append(
            "UPDATE public.vademecum_active_ingredients "
            f"SET pk_classifier_families = {vv.sql_text_array(row['pk_classifier_families'])}, "
            f"content_hash = {vv.sql_str(nh)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(did)};"
        )

    sql.extend(["", "-- 4) Promote DRG-ETANOL and DRG-JUGO-TORONJA as non-prescribable interaction_trigger rows."])
    for trig in INTERACTION_TRIGGERS:
        did = trig["drug_id"]
        row = by_id[did]
        nh = _ing_hash(row)
        sql.append(
            "UPDATE public.vademecum_active_ingredients "
            "SET monograph_status = 'interaction_trigger', "
            "validation_status = 'validated', "
            "guardia_adult_dosing = NULL, "
            "dosing_source = NULL, "
            f"pk_classifier_families = {vv.sql_text_array(row['pk_classifier_families'])}, "
            f"approval_notes = {vv.sql_str(trig['approval_notes'])}, "
            f"content_hash = {vv.sql_str(nh)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(did)};"
        )

    sql.extend(["", "-- 5) Populate verified adult dosing for the 15 Top-315 blockers (never overwriting numeric doses)."])
    for upd in BLOCKER_DOSING_UPDATES:
        did = upd["drug_id"]
        row = by_id[did]
        nh = _ing_hash(row)
        guard_where = (
            f"AND COALESCE(guardia_adult_dosing, '') !~* {vv.sql_str(DOSE_SQL_PATTERN)}"
            if upd["allow_replace_descriptive"]
            else "AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL"
        )
        sql.append(
            f"-- {did} | {upd['dosing_source']} | setid={upd['set_id']} | pub={upd['published_date']}"
        )
        sql.append(
            "UPDATE public.vademecum_active_ingredients "
            f"SET guardia_adult_dosing = {vv.sql_str(row['guardia_adult_dosing'])}, "
            f"dosing_source = {vv.sql_str(row['dosing_source'])}, "
            f"approval_notes = {vv.sql_str(upd['approval_notes'])}, "
            f"content_hash = {vv.sql_str(nh)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(did)} "
            "AND monograph_status = 'validated_monograph' "
            "AND validation_status = 'validated' "
            f"{guard_where};"
        )

    sql.extend([
        "",
        "-- 6) Update resolution, prescribable search, and Guardia evaluation RPCs.",
        rpcs_sql,
        "",
        "-- 7) Publish newly qualified validated monographs (numeric adult dose + unit) and interaction_trigger rows.",
        "UPDATE public.vademecum_active_ingredients",
        "SET publication_status = 'approved_published',",
        f"    curated_by = {vv.sql_str(CURATOR)}",
        "WHERE validation_status = 'validated'",
        "  AND (",
        "      (",
        "          monograph_status = 'validated_monograph'",
        f"          AND guardia_adult_dosing ~* {vv.sql_str(DOSE_SQL_PATTERN)}",
        "      )",
        "      OR (",
        "          monograph_status = 'interaction_trigger'",
        "          AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL",
        "      )",
        "  );",
        "",
        "-- 8) Recompute child publication strictly from the approved ingredient cohort (including pk_classifier_families).",
        *_published_family_cte("published_family_ids"),
        "UPDATE public.vademecum_drug_families f",
        "SET publication_status = 'approved_published'",
        "WHERE f.publication_status = 'pending_clinical_approval'",
        "  AND f.validation_status = 'validated'",
        "  AND f.id IN (SELECT id FROM published_family_ids);",
        "",
        "UPDATE public.vademecum_drug_interactions",
        "SET publication_status = 'approved_published'",
        "WHERE publication_status = 'pending_clinical_approval'",
        "  AND validation_status = 'validated'",
        "  AND drug_a_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')",
        "  AND (",
        "      target_drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')",
        "      OR target_family_id IN (",
        "          " + "\n          ".join(_published_family_cte("family_ids")),
        "          SELECT id FROM family_ids",
        "      )",
        "  );",
        "",
        "UPDATE public.vademecum_patient_context_rules",
        "SET publication_status = 'approved_published'",
        "WHERE publication_status = 'pending_clinical_approval'",
        "  AND validation_status = 'validated'",
        "  AND (",
        "      drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')",
        "      OR family_id IN (",
        "          " + "\n          ".join(_published_family_cte("family_ids")),
        "          SELECT id FROM family_ids",
        "      )",
        "  );",
        "",
        "UPDATE public.vademecum_adverse_reactions",
        "SET publication_status = 'approved_published'",
        "WHERE publication_status = 'pending_clinical_approval'",
        "  AND validation_status = 'validated'",
        "  AND (",
        "      drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')",
        "      OR family_id IN (",
        "          " + "\n          ".join(_published_family_cte("family_ids")),
        "          SELECT id FROM family_ids",
        "      )",
        "  );",
        "",
        "UPDATE public.vademecum_therapeutic_alternatives",
        "SET publication_status = 'approved_published'",
        "WHERE publication_status = 'pending_clinical_approval'",
        "  AND validation_status = 'validated'",
        "  AND problematic_drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published')",
        "  AND alternative_drug_id IN (SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published');",
    ])

    new_pub_drugs_sql = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKER_DOSING_UPDATES)
    legacy_15_sql = ", ".join(vv.sql_str(x) for x in REMAINING_LEGACY_15_IDS)

    sql.extend([
        "",
        "-- 9) Safety net: assert post-PR1 cohort, strict numeric dose gate, triggers, and zero orphan target families.",
        "DO $$",
        "DECLARE",
        "    v_total int;",
        "    v_published int;",
        "    v_published_drugs int;",
        "    v_published_triggers int;",
        "    v_pending int;",
        "    v_curated int;",
        "    v_pending_review int;",
        "    v_new_blockers_ok int;",
        "    v_orphan_target_fams int;",
        "BEGIN",
        "    SELECT",
        "        count(*),",
        "        count(*) FILTER (WHERE publication_status = 'approved_published'),",
        "        count(*) FILTER (WHERE publication_status = 'approved_published' AND monograph_status = 'validated_monograph'),",
        "        count(*) FILTER (WHERE publication_status = 'approved_published' AND monograph_status = 'interaction_trigger'),",
        "        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),",
        f"        count(*) FILTER (WHERE curated_by = {vv.sql_str(CURATOR)}),",
        "        count(*) FILTER (WHERE validation_status = 'extracted_pending_review')",
        "    INTO v_total, v_published, v_published_drugs, v_published_triggers, v_pending, v_curated, v_pending_review",
        "    FROM public.vademecum_active_ingredients;",
        "",
        "    IF v_total <> 336 OR v_published <> 299 OR v_published_drugs <> 297 OR v_published_triggers <> 2",
        "       OR v_pending <> 37 OR v_curated <> 299 OR v_pending_review <> 0 THEN",
        "        RAISE EXCEPTION 'pr1_pk_engine: unexpected counts total/pub/drugs/triggers/pend/curated/review=%/%/%/%/%/%/%',",
        "            v_total, v_published, v_published_drugs, v_published_triggers, v_pending, v_curated, v_pending_review;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_new_blockers_ok",
        "    FROM public.vademecum_active_ingredients",
        f"    WHERE id IN ({new_pub_drugs_sql})",
        "      AND monograph_status = 'validated_monograph'",
        "      AND validation_status = 'validated'",
        "      AND publication_status = 'approved_published'",
        f"      AND curated_by = {vv.sql_str(CURATOR)};",
        "    IF v_new_blockers_ok <> 15 THEN",
        "        RAISE EXCEPTION 'pr1_pk_engine: expected all 15 Top-315 blockers published, got %', v_new_blockers_ok;",
        "    END IF;",
        "",
        "    IF EXISTS (",
        "        SELECT 1 FROM public.vademecum_active_ingredients",
        "        WHERE publication_status = 'approved_published'",
        "          AND monograph_status = 'validated_monograph'",
        f"          AND COALESCE(guardia_adult_dosing, '') !~* {vv.sql_str(DOSE_SQL_PATTERN)}",
        "    ) THEN",
        "        RAISE EXCEPTION 'pr1_pk_engine: every published validated_monograph must have numeric adult dose and unit';",
        "    END IF;",
        "",
        "    IF EXISTS (",
        "        SELECT 1 FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR', {legacy_15_sql})",
        "          AND publication_status <> 'pending_clinical_approval'",
        "    ) THEN",
        "        RAISE EXCEPTION 'pr1_pk_engine: appendix-only and remaining legacy non-numeric rows must stay pending';",
        "    END IF;",
        "",
        "    WITH RECURSIVE published_fams(id, parent_family_id) AS (",
        "        SELECT f.id, f.parent_family_id",
        "        FROM public.vademecum_drug_families f",
        "        WHERE f.id IN (",
        "            SELECT DISTINCT family_id FROM public.vademecum_active_ingredients",
        "            WHERE publication_status = 'approved_published' AND family_id IS NOT NULL",
        "            UNION",
        "            SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))",
        "            FROM public.vademecum_active_ingredients",
        "            WHERE publication_status = 'approved_published'",
        "        )",
        "        UNION",
        "        SELECT parent.id, parent.parent_family_id",
        "        FROM public.vademecum_drug_families parent",
        "        JOIN published_fams child ON child.parent_family_id = parent.id",
        "    )",
        "    SELECT count(DISTINCT i.target_family_id) INTO v_orphan_target_fams",
        "    FROM public.vademecum_drug_interactions i",
        "    WHERE i.publication_status = 'approved_published'",
        "      AND i.target_family_id IS NOT NULL",
        "      AND i.target_family_id NOT IN (SELECT id FROM published_fams);",
        "",
        "    IF v_orphan_target_fams <> 0 THEN",
        "        RAISE EXCEPTION 'pr1_pk_engine: % published interaction target_family_id(s) have zero published members', v_orphan_target_fams;",
        "    END IF;",
        "",
        "    IF EXISTS (SELECT 1 FROM public.vademecum_patient_faq WHERE publication_status <> 'pending_clinical_approval')",
        "       OR EXISTS (SELECT 1 FROM public.vademecum_presentations WHERE publication_status <> 'pending_clinical_approval') THEN",
        "        RAISE EXCEPTION 'pr1_pk_engine: patient FAQ and presentations must remain pending';",
        "    END IF;",
        "END $$;",
        "",
        "COMMIT;",
        "",
    ])

    MIGRATION_PATH.write_text("\n".join(sql), encoding="utf-8")

    # Write PR 1 audit + updated PUBLICACION.audit.json
    dosing_source_dist = {
        "Goodman 14e": sum(1 for r in ingredients if r.get("dosing_source") == "Goodman 14e"),
        "FDA label": sum(1 for r in ingredients if r.get("dosing_source") == "FDA label"),
        "DailyMed": sum(1 for r in ingredients if r.get("dosing_source") == "DailyMed"),
        "ANVISA bula": sum(1 for r in ingredients if r.get("dosing_source") == "ANVISA bula"),
        "ANMAT prospecto": sum(1 for r in ingredients if r.get("dosing_source") == "ANMAT prospecto"),
        "EMA SmPC": sum(1 for r in ingredients if r.get("dosing_source") == "EMA SmPC"),
        "NULL": sum(1 for r in ingredients if r.get("dosing_source") is None),
    }

    pr1_audit = {
        "phase": "pr1_pk_engine_and_blockers",
        "executed_at": datetime.now(timezone.utc).isoformat(),
        "migration": "supabase/migrations/20261212150000_vademecum_pk_engine_and_blockers.sql",
        "counts_before": {
            "total_active_ingredients": 336,
            "approved_published": len(pub_before_set),
            "pending_total": 336 - len(pub_before_set),
        },
        "counts_after": {
            "total_active_ingredients": len(ingredients),
            "validated_monographs": sum(1 for r in ingredients if r["monograph_status"] == "validated_monograph" and r["validation_status"] == "validated"),
            "interaction_triggers": sum(1 for r in ingredients if r["monograph_status"] == "interaction_trigger" and r["validation_status"] == "validated"),
            "extracted_pending_review": sum(1 for r in ingredients if r["validation_status"] == "extracted_pending_review"),
            "with_nonblank_dosing": sum(1 for r in ingredients if (r.get("guardia_adult_dosing") or "").strip()),
            "with_null_dosing": sum(1 for r in ingredients if not (r.get("guardia_adult_dosing") or "").strip()),
            "approved_published": len(published_ids),
            "approved_prescribable_drugs": sum(1 for did in published_ids if by_id[did]["monograph_status"] == "validated_monograph"),
            "approved_interaction_triggers": sum(1 for did in published_ids if by_id[did]["monograph_status"] == "interaction_trigger"),
            "pending_total": len(pending_ids),
            "dosing_source_distribution": dosing_source_dist,
        },
        "pk_family_published_members_before": fam_members_before,
        "pk_family_published_members_after": fam_members_after,
        "unlocked_interactions_count": len(unlocked_interactions),
        "unlocked_interactions": unlocked_interactions,
    }
    (CHAPTERS_DIR / "PR1-PK-ENGINE-UNLOCK.audit.json").write_text(
        json.dumps(pr1_audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    pub_before["migration"] = "supabase/migrations/20261212150000_vademecum_pk_engine_and_blockers.sql"
    pub_before["counts"] = {
        "total_active_ingredients": len(ingredients),
        "approved_published": len(published_ids),
        "approved_prescribable_drugs": pr1_audit["counts_after"]["approved_prescribable_drugs"],
        "approved_interaction_triggers": pr1_audit["counts_after"]["approved_interaction_triggers"],
        "pending_without_adult_dosing": len(pending_ids),
        "pending_extracted_pending_review": 0,
        "pending_total": len(pending_ids),
    }
    pub_before["published_drug_ids"] = published_ids
    pub_before["pending_without_adult_dosing_drug_ids"] = pending_ids
    pub_before["pending_extracted_review_drugs"] = []
    pub_audit_path.write_text(json.dumps(pub_before, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(json.dumps(pr1_audit["counts_after"], indent=2, ensure_ascii=False))
    print(f"UNLOCKED_INTERACTIONS={len(unlocked_interactions)}")
    for u in unlocked_interactions:
        print(f"  {u['id']} | {u['drug_a_id']} -> {u['target']} ({u['target_type']}) | {u['severity_tier']}")
    print("PK_FAMILIES_AFTER:", json.dumps(fam_members_after, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
