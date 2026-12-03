#!/usr/bin/env python3
"""
Incremental idempotent chapter merger for AutaMedica Clinical Vademécum.
Preserves records from all other chapters and upgrades cross-reference stubs cleanly.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path("/root/Autamedica-src/.vademecum-worktree/data/clinical-vademecum")
TABLES_DIR = DATA_DIR / "tables"
CHAPTERS_DIR = DATA_DIR / "chapters"
INVENTORY_JSON = DATA_DIR / "master_inventory.json"


def _load_list(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def _upsert_by_id(
    existing: list[dict],
    incoming: list[dict],
    is_stub_fn=None,
) -> tuple[list[dict], int, int]:
    """Merge incoming records into existing by stable `id`.
    Never downgrades a validated record with a cross-reference stub.
    Returns (merged_list, new_count, updated_count).
    """
    by_id: dict[str, dict] = {row["id"]: row for row in existing}
    new_count = 0
    updated_count = 0

    for rec in incoming:
        rid = rec["id"]
        if rid not in by_id:
            by_id[rid] = rec
            new_count += 1
            continue

        cur = by_id[rid]
        if is_stub_fn and is_stub_fn(rec) and not is_stub_fn(cur):
            # Never overwrite a validated/full record with a stub
            continue

        if cur != rec:
            by_id[rid] = rec
            updated_count += 1

    merged = sorted(by_id.values(), key=lambda r: r["id"])
    return merged, new_count, updated_count


def apply_chapter_bundle(
    chapter_id: str,
    families: list[dict],
    ingredients: list[dict],
    interactions: list[dict],
    context_rules: list[dict],
    adverse_reactions: list[dict],
    alternatives: list[dict],
    validation_notes: str,
) -> dict:
    TABLES_DIR.mkdir(parents=True, exist_ok=True)
    CHAPTERS_DIR.mkdir(parents=True, exist_ok=True)

    stats = {}

    specs = [
        ("families.json", families, lambda r: r.get("validation_status") == "cross_ref_stub"),
        ("active_ingredients.json", ingredients, lambda r: r.get("monograph_status") == "stub_from_cross_reference"),
        ("interactions.json", interactions, None),
        ("patient_context_rules.json", context_rules, None),
        ("adverse_reactions.json", adverse_reactions, None),
        ("therapeutic_alternatives.json", alternatives, None),
    ]

    for fname, inc, stub_fn in specs:
        fpath = TABLES_DIR / fname
        cur = _load_list(fpath)
        merged, added, updated = _upsert_by_id(cur, inc, stub_fn)
        fpath.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        stats[fname] = {"added": added, "updated": updated, "total_in_table": len(merged)}

    inventory = json.loads(INVENTORY_JSON.read_text(encoding="utf-8"))
    found = False
    for u in inventory["units"]:
        if u["id"] == chapter_id:
            u["status"] = "completed_validated"
            u["validation_notes"] = validation_notes
            found = True
            break
    if not found:
        raise KeyError(f"Chapter {chapter_id} not found in master_inventory.json")

    INVENTORY_JSON.write_text(json.dumps(inventory, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    audit = {
        "chapter_id": chapter_id,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "validation_notes": validation_notes,
        "merge_stats": stats,
    }
    (CHAPTERS_DIR / f"{chapter_id}.audit.json").write_text(
        json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return audit
