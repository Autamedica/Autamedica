#!/usr/bin/env python3
"""
Execute verified extraction and incremental merge for Goodman & Gilman 14e,
Capítulo 14: Agonistas y antagonistas adrenérgicos (pp. PDF 446-512,
Douglas G. Tilley; Steven R. Houser; Walter J. Koch), then validate tables,
update master_inventory.json / MASTER_INVENTORY.md / seed_clinical_vademecum.sql,
and emit the idempotent pending-only CH-14 Supabase migration.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPTS_DIR.parent
ROOT_DIR = DATA_DIR.parent.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch14_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch14_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

# Override hardcoded worktree paths so execution works cleanly in any isolated worktree.
merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = DATA_DIR / "tables"
merge_chapter.CHAPTERS_DIR = DATA_DIR / "chapters"
merge_chapter.INVENTORY_JSON = DATA_DIR / "master_inventory.json"

vv.ROOT = ROOT_DIR
vv.DATA_DIR = DATA_DIR
vv.TABLES_DIR = DATA_DIR / "tables"
vv.SEED_SQL = ROOT_DIR / "supabase" / "seed_clinical_vademecum.sql"
vv.INVENTORY_JSON = DATA_DIR / "master_inventory.json"
vv.INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"

EXISTING_CH14_DRUG_IDS = [
    "DRG-ADRENALINA",
    "DRG-ATENOLOL",
    "DRG-DOPAMINA",
    "DRG-METOPROLOL",
    "DRG-NORADRENALINA",
    "DRG-PROPRANOLOL",
    "DRG-TAMSULOSINA",
]
REUSED_OTHER_CHAPTER_ADRENERGICS = {
    "DRG-CARVEDILOL": "CH-33",
    "DRG-SALBUTAMOL": "CH-44",
    "DRG-FORMOTEROL": "CH-44",
    "DRG-TIZANIDINA": "CH-13",
}
NON_MONOGRAPH_TABLE_ONLY_MENTIONS = [
    "bitolterol",
    "isoetarina",
    "carniterol",
    "tolazolina",
    "trimazosina",
    "nafazolina",
    "xilometazolina",
    "propilhexedrina",
    "bevantolol",
    "bopindolol",
    "nipradilol",
    "tilisolol",
]

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 14 (pp. 446-512, Douglas G. Tilley; "
    "Steven R. Houser; Walter J. Koch): inventario congelado de 74 principios activos "
    "primarios de CH-14 (7 existentes reutilizados intactos sin alterar hash + 67 nuevos: "
    "10 con dosis adulta numérica explícita en Goodman 14e, 35 con dosis NULL en Goodman "
    "completadas desde openFDA con setid/fecha verificados — incluido DRG-BISOPROLOL que "
    "cierra la brecha Android — y 22 bloqueados explícitamente en NULL por retiro, ausencia "
    "de etiqueta humana activa o unidad no cuantificada; además 4 adrenérgicos ya cargados "
    "en otros capítulos [carvedilol CH-33, salbutamol/formoterol CH-44, tizanidina CH-13] "
    "reutilizados sin duplicar). 10 familias CH-14 (3 existentes + 7 nuevas), 80 interacciones "
    "(8 existentes + 72 nuevas sin duplicar pares previos), 27 reglas de contexto (3 existentes "
    "+ 24 nuevas), 24 RAM (4 existentes + 20 nuevas) y 15 alternativas terapéuticas justificadas "
    "(1 existente + 14 nuevas). 0 filas publicadas (todo lo nuevo en pending_clinical_approval)."
)

MIGRATION_PATH = (
    ROOT_DIR
    / "supabase"
    / "migrations"
    / "20261228120000_seed_vademecum_ch14_adrenergicos_betabloqueantes.sql"
)


def _extract_id(sql_line: str) -> str | None:
    marker = "VALUES ('"
    idx = sql_line.find(marker)
    if idx == -1:
        return None
    rest = sql_line[idx + len(marker):]
    end = rest.find("'")
    return rest[:end] if end != -1 else None


def build_ch14_migration() -> None:
    seed_lines = vv.SEED_SQL.read_text(encoding="utf-8").splitlines()
    new_fam_ids = {f["id"] for f in FAMILIES}
    new_drug_ids = {d["id"] for d in INGREDIENTS}
    new_int_ids = {x["id"] for x in INTERACTIONS}
    new_ctx_ids = {x["id"] for x in CONTEXT_RULES}
    new_adr_ids = {x["id"] for x in ADVERSE_REACTIONS}
    new_alt_ids = {x["id"] for x in THERAPEUTIC_ALTERNATIVES}

    goodman_new = [d["id"] for d in INGREDIENTS if d.get("dosing_source") == "Goodman 14e"]
    fda_new = [d["id"] for d in INGREDIENTS if d.get("dosing_source") == "FDA label"]
    blocked_new = [d["id"] for d in INGREDIENTS if not d.get("guardia_adult_dosing")]

    selected: list[str] = []
    counts = {"chapters": 0, "families": 0, "ingredients": 0, "interactions": 0, "context": 0, "adrs": 0, "alternatives": 0}

    for line in seed_lines:
        if line.startswith("INSERT INTO public.vademecum_chapters "):
            if _extract_id(line) == "CH-14":
                selected.append(line)
                counts["chapters"] += 1
        elif line.startswith("INSERT INTO public.vademecum_drug_families "):
            if _extract_id(line) in new_fam_ids:
                selected.append(line)
                counts["families"] += 1
        elif line.startswith("INSERT INTO public.vademecum_active_ingredients "):
            if _extract_id(line) in new_drug_ids:
                selected.append(line)
                counts["ingredients"] += 1
        elif line.startswith("INSERT INTO public.vademecum_drug_interactions "):
            if _extract_id(line) in new_int_ids:
                selected.append(line)
                counts["interactions"] += 1
        elif line.startswith("INSERT INTO public.vademecum_patient_context_rules "):
            if _extract_id(line) in new_ctx_ids:
                selected.append(line)
                counts["context"] += 1
        elif line.startswith("INSERT INTO public.vademecum_adverse_reactions "):
            if _extract_id(line) in new_adr_ids:
                selected.append(line)
                counts["adrs"] += 1
        elif line.startswith("INSERT INTO public.vademecum_therapeutic_alternatives "):
            if _extract_id(line) in new_alt_ids:
                selected.append(line)
                counts["alternatives"] += 1

    assert counts["chapters"] == 1, counts
    assert counts["families"] == len(FAMILIES), counts
    assert counts["ingredients"] == len(INGREDIENTS), counts
    assert counts["interactions"] == len(INTERACTIONS), counts
    assert counts["context"] == len(CONTEXT_RULES), counts
    assert counts["adrs"] == len(ADVERSE_REACTIONS), counts
    assert counts["alternatives"] == len(THERAPEUTIC_ALTERNATIVES), counts

    blocked_sql_list = ", ".join(f"'{i}'" for i in sorted(blocked_new))
    existing_ch14_sql_list = ", ".join(f"'{i}'" for i in sorted(EXISTING_CH14_DRUG_IDS))

    header = [
        "-- ============================================================================",
        "-- Migration: 20261228120000_seed_vademecum_ch14_adrenergicos_betabloqueantes.sql",
        "-- Ref: #1352 (Vademecum Nivel 1 Tanda 1 — CH-14 adrenérgicos y betabloqueantes)",
        "-- Source: Goodman & Gilman 14e, Cap. 14 (pp. PDF 446-512) + openFDA single-agent",
        "--         labels strictly filling NULL adult dosing (never overriding Goodman).",
        "-- Idempotent migration generated verbatim from validate_vademecum.py output.",
        "-- GOVERNANCE GUARD:",
        "--   * Every newly inserted row defaults to publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows are approved or published by this migration; 299 existing approved",
        "--     entries (including the 7 reused CH-14 monographs) remain untouched.",
        f"--   * CH-14 frozen delta: +{len(FAMILIES)} families, +{len(INGREDIENTS)} active ingredients",
        f"--     ({len(goodman_new)} Goodman 14e numeric dose + {len(fda_new)} openFDA NULL-fill +",
        f"--     {len(blocked_new)} explicitly blocked NULL), +{len(INTERACTIONS)} interactions,",
        f"--     +{len(CONTEXT_RULES)} context rules, +{len(ADVERSE_REACTIONS)} ADRs,",
        f"--     +{len(THERAPEUTIC_ALTERNATIVES)} justified therapeutic alternatives.",
        "--   * Closes verified Android gap: DRG-BISOPROLOL (pending_clinical_approval).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
    ]

    footer = [
        "",
        "-- Post-migration integrity & governance verification (0 new publications).",
        "DO $ch14_verify$",
        "DECLARE",
        "    v_ch14_status text;",
        "    v_ch14_pub text;",
        "    v_pub_total int;",
        "    v_pending_total int;",
        "    v_ch14_total int;",
        "    v_ch14_existing_pub int;",
        "    v_ch14_new_pending int;",
        "    v_ch14_blocked_null int;",
        "    v_biso_ok boolean;",
        "BEGIN",
        "    SELECT status, publication_status INTO v_ch14_status, v_ch14_pub",
        "    FROM public.vademecum_chapters WHERE id = 'CH-14';",
        "    IF v_ch14_status <> 'completed_validated' OR v_ch14_pub <> 'pending_clinical_approval' THEN",
        "        RAISE EXCEPTION 'ch14_verify: unexpected CH-14 chapter state status=% pub=%', v_ch14_status, v_ch14_pub;",
        "    END IF;",
        "",
        "    SELECT",
        "        count(*) FILTER (WHERE publication_status = 'approved_published'),",
        "        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval')",
        "    INTO v_pub_total, v_pending_total",
        "    FROM public.vademecum_active_ingredients;",
        f"    IF v_pub_total <> 299 OR v_pending_total <> {37 + len(INGREDIENTS)} THEN",
        "        RAISE EXCEPTION 'ch14_verify: publication totals drifted pub=% pending=%', v_pub_total, v_pending_total;",
        "    END IF;",
        "",
        "    SELECT",
        "        count(*),",
        f"        count(*) FILTER (WHERE id IN ({existing_ch14_sql_list}) AND publication_status = 'approved_published'),",
        f"        count(*) FILTER (WHERE id NOT IN ({existing_ch14_sql_list}) AND publication_status = 'pending_clinical_approval'),",
        f"        count(*) FILTER (WHERE id IN ({blocked_sql_list}) AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL AND dosing_source IS NULL AND publication_status = 'pending_clinical_approval')",
        "    INTO v_ch14_total, v_ch14_existing_pub, v_ch14_new_pending, v_ch14_blocked_null",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE primary_chapter_id = 'CH-14';",
        f"    IF v_ch14_total <> {7 + len(INGREDIENTS)} OR v_ch14_existing_pub <> 7 OR v_ch14_new_pending <> {len(INGREDIENTS)} OR v_ch14_blocked_null <> {len(blocked_new)} THEN",
        "        RAISE EXCEPTION 'ch14_verify: CH-14 ingredient invariant failed total=% existing_pub=% new_pending=% blocked_null=%',",
        "            v_ch14_total, v_ch14_existing_pub, v_ch14_new_pending, v_ch14_blocked_null;",
        "    END IF;",
        "",
        "    SELECT EXISTS (",
        "        SELECT 1 FROM public.vademecum_active_ingredients",
        "        WHERE id = 'DRG-BISOPROLOL'",
        "          AND primary_chapter_id = 'CH-14'",
        "          AND family_id = 'FAM-BETABLOQUEANTES'",
        "          AND monograph_status = 'validated_monograph'",
        "          AND validation_status = 'validated'",
        "          AND publication_status = 'pending_clinical_approval'",
        "          AND dosing_source = 'FDA label'",
        "          AND guardia_adult_dosing ~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'",
        "    ) INTO v_biso_ok;",
        "    IF NOT v_biso_ok THEN",
        "        RAISE EXCEPTION 'ch14_verify: DRG-BISOPROLOL missing or fails pending/dose-gate contract';",
        "    END IF;",
        "END $ch14_verify$;",
        "",
        "COMMIT;",
        "",
    ]

    MIGRATION_PATH.write_text("\n".join(header + selected + footer), encoding="utf-8")
    print(f"WROTE MIGRATION: {MIGRATION_PATH} ({len(selected)} INSERT statements)")


def main() -> int:
    # Guard: ensure no incoming CH-14 ingredient collides with existing approved CH-14 or cross-chapter IDs
    cur_ings = json.loads((DATA_DIR / "tables" / "active_ingredients.json").read_text(encoding="utf-8"))
    existing_ids = {r["id"] for r in cur_ings}
    collisions = sorted(set(d["id"] for d in INGREDIENTS) & existing_ids)
    # Allow idempotent re-runs of this exact script, but never touch the 7 pre-existing CH-14 or cross-chapter drugs
    forbidden = set(EXISTING_CH14_DRUG_IDS) | set(REUSED_OTHER_CHAPTER_ADRENERGICS)
    bad = sorted(set(d["id"] for d in INGREDIENTS) & forbidden)
    if bad:
        raise RuntimeError(f"Refusing to modify pre-existing reused drugs: {bad}")

    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-14",
        families=FAMILIES,
        ingredients=INGREDIENTS,
        interactions=INTERACTIONS,
        context_rules=CONTEXT_RULES,
        adverse_reactions=ADVERSE_REACTIONS,
        alternatives=THERAPEUTIC_ALTERNATIVES,
        validation_notes=VALIDATION_NOTES,
    )

    rc = vv.validate_and_export()
    if rc != 0:
        return rc

    build_ch14_migration()

    goodman_dosed = sorted(d["id"] for d in INGREDIENTS if d.get("dosing_source") == "Goodman 14e")
    fda_dosed = sorted(d["id"] for d in INGREDIENTS if d.get("dosing_source") == "FDA label")
    blocked_null = [
        {"id": d["id"], "inn_es": d["inn_es"], "source_pages": d["source_pages"], "reason": d["pregnancy_lactation_summary"]}
        for d in INGREDIENTS
        if not d.get("guardia_adult_dosing")
    ]

    # Enrich CH-14.audit.json with frozen real denominator and explicit blocked list
    audit_path = DATA_DIR / "chapters" / "CH-14.audit.json"
    audit.update({
        "issue_ref": "#1352",
        "source_primary": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 14 (pp. PDF 446-512, Douglas G. Tilley; Steven R. Houser; Walter J. Koch)",
        "governance": {
            "publication_status_new_rows": "pending_clinical_approval",
            "new_publications_count": 0,
            "qx_prod_writes": 0,
            "migration_applied": False,
            "dose_gate_intact": True,
            "android_gap_closed": ["DRG-BISOPROLOL"],
        },
        "frozen_denominator": {
            "chapter_id": "CH-14",
            "pdf_pages": "446-512 (67p)",
            "families": {"existing_reused": 3, "new": len(FAMILIES), "total_ch14": 3 + len(FAMILIES)},
            "active_ingredients": {
                "existing_ch14_reused_intact": len(EXISTING_CH14_DRUG_IDS),
                "existing_other_chapters_reused_without_duplication": REUSED_OTHER_CHAPTER_ADRENERGICS,
                "new_ch14_monographs": len(INGREDIENTS),
                "total_ch14_primary": len(EXISTING_CH14_DRUG_IDS) + len(INGREDIENTS),
                "new_dosing_goodman_14e": len(goodman_dosed),
                "new_dosing_fda_label_null_fill": len(fda_dosed),
                "new_dosing_dailymed_null_fill": 0,
                "new_blocked_null_dosing": len(blocked_null),
                "non_monograph_table_only_mentions_excluded": NON_MONOGRAPH_TABLE_ONLY_MENTIONS,
            },
            "interactions": {"existing_ch14": 8, "new_ch14": len(INTERACTIONS), "total_ch14": 8 + len(INTERACTIONS)},
            "patient_context_rules": {"existing_ch14": 3, "new_ch14": len(CONTEXT_RULES), "total_ch14": 3 + len(CONTEXT_RULES)},
            "adverse_reactions": {"existing_ch14": 4, "new_ch14": len(ADVERSE_REACTIONS), "total_ch14": 4 + len(ADVERSE_REACTIONS)},
            "therapeutic_alternatives": {"existing_ch14": 1, "new_ch14": len(THERAPEUTIC_ALTERNATIVES), "total_ch14": 1 + len(THERAPEUTIC_ALTERNATIVES)},
        },
        "dosing_breakdown": {
            "goodman_14e_ids": goodman_dosed,
            "fda_label_null_fill_ids": fda_dosed,
            "blocked_null_dosing": blocked_null,
        },
        "migration_file": str(MIGRATION_PATH.relative_to(ROOT_DIR)),
        "audit_updated_at": datetime.now(timezone.utc).isoformat(),
    })
    audit_path.write_text(json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(audit["frozen_denominator"], indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
