#!/usr/bin/env python3
"""
Phase A — Apply verified openFDA & DailyMed adult dosing ONLY to validated
monographs where `guardia_adult_dosing IS NULL`, backfill `'Goodman 14e'` on
existing Goodman doses, run `validate_vademecum.py`, and generate the idempotent
SQL migration `20261209070000_add_dosing_source_and_fda_adult_dosing.sql`.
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
MIGRATION_PATH = ROOT_DIR / "supabase" / "migrations" / "20261209070000_add_dosing_source_and_fda_adult_dosing.sql"

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import validate_vademecum as vv  # noqa: E402
from fda_dosing_data import FDA_ADULT_DOSING_ENTRIES, REMAINING_NULL_HUECOS  # noqa: E402


def _normalize_cefuroxima_citation(entry: dict) -> str:
    # Cefuroxima explicitly cites both IV and oral axetil setids inside adult_regimen_es
    if entry["drug_id"] == "DRG-CEFUROXIMA":
        return entry["guardia_adult_dosing"].split(" [FDA label: Cefuroxime Sodium IV")[0] + "."
    return entry["guardia_adult_dosing"]


def main() -> int:
    ing_path = TABLES_DIR / "active_ingredients.json"
    ingredients: list[dict] = json.loads(ing_path.read_text(encoding="utf-8"))
    by_id = {r["id"]: r for r in ingredients}

    backfilled_goodman = 0
    for row in ingredients:
        if (row.get("guardia_adult_dosing") or "").strip():
            if not row.get("dosing_source"):
                row["dosing_source"] = "Goodman 14e"
                backfilled_goodman += 1
            elif row["dosing_source"] == "Goodman 14e":
                pass
        else:
            row["dosing_source"] = None

    completed: list[dict] = []
    for entry in FDA_ADULT_DOSING_ENTRIES:
        did = entry["drug_id"]
        if did not in by_id:
            raise KeyError(f"Unknown drug_id in FDA dataset: {did}")
        row = by_id[did]
        if row["monograph_status"] != "validated_monograph" or row["validation_status"] != "validated":
            raise ValueError(f"Refusing to add dose to non-validated/stub drug {did}")
        # Never overwrite an existing Goodman 14e dose!
        existing_dose = (row.get("guardia_adult_dosing") or "").strip()
        if existing_dose:
            if row.get("dosing_source") == "Goodman 14e":
                raise RuntimeError(f"STOP: {did} already has a Goodman 14e adult dose; refusing overwrite")
        final_dose = _normalize_cefuroxima_citation(entry)
        row["guardia_adult_dosing"] = final_dose
        row["dosing_source"] = entry["dosing_source"]
        completed.append({
            "drug_id": did,
            "inn_es": row["inn_es"],
            "primary_chapter_id": row["primary_chapter_id"],
            "dosing_source": entry["dosing_source"],
            "label_drug": entry["label_drug"],
            "set_id": entry["set_id"],
            "published_date": entry["published_date"],
            "source_url": entry["source_url"],
            "guardia_adult_dosing": final_dose,
        })

    ing_path.write_text(json.dumps(ingredients, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Point validate_vademecum at current worktree explicitly and validate/export seed
    vv.ROOT = ROOT_DIR
    vv.DATA_DIR = DATA_DIR
    vv.TABLES_DIR = TABLES_DIR
    vv.SEED_SQL = ROOT_DIR / "supabase" / "seed_clinical_vademecum.sql"
    vv.INVENTORY_JSON = DATA_DIR / "master_inventory.json"
    vv.INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"

    rc = vv.validate_and_export()
    if rc != 0:
        return rc

    # Build deterministic idempotent SQL migration using validate_vademecum's exact content_hash
    sql_lines = [
        "-- Second Source Phase A: Add dosing_source governance column, backfill Goodman 14e,",
        "-- and populate 25 adult dosing regimens strictly WHERE guardia_adult_dosing IS NULL",
        "-- from verified openFDA (21) and DailyMed (4) labels.",
        "-- GOVERNANCE GUARD: Never overrides Goodman 14e dosing, leaves publication_status untouched",
        "-- ('pending_clinical_approval'; 0 rows approved in migration), and 8 unresolved drugs remain NULL.",
        "",
        "BEGIN;",
        "",
        "ALTER TABLE public.vademecum_active_ingredients",
        "    ADD COLUMN IF NOT EXISTS dosing_source text;",
        "",
        "DO $constraint$",
        "BEGIN",
        "    IF NOT EXISTS (",
        "        SELECT 1",
        "        FROM pg_constraint",
        "        WHERE conname = 'chk_vademecum_dosing_source'",
        "          AND conrelid = 'public.vademecum_active_ingredients'::regclass",
        "    ) THEN",
        "        ALTER TABLE public.vademecum_active_ingredients",
        "            ADD CONSTRAINT chk_vademecum_dosing_source",
        "            CHECK (dosing_source IS NULL OR dosing_source IN ('Goodman 14e', 'FDA label', 'DailyMed'));",
        "    END IF;",
        "END $constraint$;",
        "",
        "-- Backfill existing Goodman & Gilman 14e adult regimens without touching null-dosing rows.",
        "UPDATE public.vademecum_active_ingredients",
        "SET dosing_source = 'Goodman 14e',",
        "    updated_at = now()",
        "WHERE NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NOT NULL",
        "  AND dosing_source IS NULL;",
        "",
        "-- Recursive idempotent dosing updates: only populate when guardia_adult_dosing IS NULL.",
    ]

    for c in completed:
        row = by_id[c["drug_id"]]
        new_hash = vv.compute_content_hash({
            "inn_es": row["inn_es"],
            "dcb_pt": row.get("dcb_pt"),
            "family": row.get("family_id"),
            "status": row["monograph_status"],
            "moa": row["mechanism_of_action"],
            "dosing": row.get("guardia_adult_dosing"),
            "renal": row["renal_adjustment_summary"],
            "hep": row["hepatic_adjustment_summary"],
            "preg": row["pregnancy_lactation_summary"],
            "val": row["validation_status"],
        })
        sql_lines.append(
            f"-- {c['drug_id']} ({c['inn_es']}) | {c['dosing_source']} | setid={c['set_id']} | pub={c['published_date']}"
        )
        sql_lines.append(
            "UPDATE public.vademecum_active_ingredients "
            f"SET guardia_adult_dosing = {vv.sql_str(row['guardia_adult_dosing'])}, "
            f"dosing_source = {vv.sql_str(row['dosing_source'])}, "
            f"content_hash = {vv.sql_str(new_hash)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(row['id'])} "
            "AND monograph_status = 'validated_monograph' "
            "AND validation_status = 'validated' "
            "AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;"
        )

    sql_lines.extend(["", "COMMIT;", ""])
    MIGRATION_PATH.write_text("\n".join(sql_lines), encoding="utf-8")

    remaining_nulls = [
        r["id"] for r in ingredients
        if r["monograph_status"] == "validated_monograph"
        and r["validation_status"] == "validated"
        and not (r.get("guardia_adult_dosing") or "").strip()
    ]
    validated_goodman = sum(
        1 for r in ingredients
        if r["monograph_status"] == "validated_monograph"
        and r["validation_status"] == "validated"
        and r.get("dosing_source") == "Goodman 14e"
    )
    audit = {
        "phase": "phase_a_openfda_dailymed_adult_dosing",
        "executed_at": datetime.now(timezone.utc).isoformat(),
        "before": {
            "validated_with_dosing": validated_goodman,
            "validated_null_dosing": len(completed) + len(remaining_nulls),
        },
        "after": {
            "validated_with_dosing": validated_goodman + len(completed),
            "total_goodman_14e_backfilled": backfilled_goodman,
            "validated_goodman_14e_count": validated_goodman,
            "fda_label_count": sum(1 for c in completed if c["dosing_source"] == "FDA label"),
            "dailymed_count": sum(1 for c in completed if c["dosing_source"] == "DailyMed"),
            "validated_null_dosing": len(remaining_nulls),
        },
        "completed": completed,
        "remaining_null_huecos": REMAINING_NULL_HUECOS,
    }
    (CHAPTERS_DIR / "FASE-A-FDA-DOSING.audit.json").write_text(
        json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(audit["after"], indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
