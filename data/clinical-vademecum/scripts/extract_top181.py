#!/usr/bin/env python3
"""
Consolidate, deduplicate, audit, validate, and generate the idempotent SQL
migration for AutaMedica's Top-181 frequent-use drugs (91 upgraded stubs +
88 new Goodman & Gilman 14e monographs; Dipirona/Metamizol excluded as verified
absent from Goodman 14e).

Usage:
    python3 data/clinical-vademecum/scripts/extract_top181.py
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPTS_DIR.parent
ROOT_DIR = DATA_DIR.parent.parent
TABLES_DIR = DATA_DIR / "tables"
CHAPTERS_DIR = DATA_DIR / "chapters"
INVENTORY_JSON = DATA_DIR / "master_inventory.json"
MIGRATION_PATH = (
    ROOT_DIR
    / "supabase"
    / "migrations"
    / "20261209090000_seed_vademecum_181_uso_frecuente.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import top181_area1_endo as area1  # noqa: E402
import top181_area2_cardio as area2  # noqa: E402
import top181_area3_resp_gi as area3  # noqa: E402
import top181_area4_cns as area4  # noqa: E402
import top181_area5_inf_immuno as area5  # noqa: E402
import validate_vademecum as vv  # noqa: E402

AREA_MODULES = [
    ("area1_endo", area1),
    ("area2_cardio", area2),
    ("area3_resp_gi", area3),
    ("area4_cns", area4),
    ("area5_inf_immuno", area5),
]

COMPLETED_IMMUTABLE_CHAPTERS = {"CH-30", "CH-36", "CH-42", "CH-57", "CH-58"}

KNOWN_SOURCE_GAPS = [
    {
        "drug": "Dipirona / Metamizol",
        "status": "excluded_not_in_goodman_14e",
        "reason": (
            "Verificado ausente en las 2.983 páginas del PDF de Goodman & Gilman 14ª ed. "
            "(búsqueda de dipirona, metamizol, pirazolonas). Excluido sin inventar datos."
        ),
    },
    {
        "drug_id": "DRG-PRIDOPIDINA",
        "status": "upgraded_from_app02_no_chapter_monograph_no_dosing",
        "reason": (
            "Solo aparece en Apéndice II (Cuadro AII-1, pp. 2977, 2981: inhibidor CYP2D6 con "
            "metoprolol AUCR 5.1x); sin desarrollo monográfico ni dosis adulta en Cap. 21."
        ),
    },
    {
        "drug_id": "DRG-DASABUVIR",
        "status": "upgraded_from_app02_no_chapter_monograph_no_dosing",
        "reason": (
            "Solo aparece en Apéndice II (Cuadro AII-2, pp. 2979, 2982: sustrato CYP2C8 con "
            "gemfibrozilo AUCR 11.3x); sin desarrollo monográfico ni dosis adulta en Cap. 63."
        ),
    },
    {
        "drug_id": "DRG-TELAPREVIR",
        "status": "upgraded_from_app02_no_chapter_monograph_no_dosing",
        "reason": (
            "Solo aparece en Apéndice II (Cuadro AII-1, pp. 2978, 2981: inhibidor CYP3A con "
            "tacrolimús AUCR 78.0x); sin desarrollo monográfico ni dosis adulta en Cap. 63."
        ),
    },
]


def _load(name: str) -> list[dict]:
    return json.loads((TABLES_DIR / name).read_text(encoding="utf-8"))


def _save(name: str, rows: list[dict]) -> None:
    (TABLES_DIR / name).write_text(
        json.dumps(rows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def _snapshot_counts(
    ings: list[dict],
    fams: list[dict],
    ints: list[dict],
    ctxs: list[dict],
    adrs: list[dict],
    alts: list[dict],
    pres: list[dict],
    units: list[dict],
) -> dict:
    validated_full = [
        d
        for d in ings
        if d["monograph_status"] == "validated_monograph"
        and d["validation_status"] == "validated"
    ]
    dosed_val = sum(
        1 for d in validated_full if (d.get("guardia_adult_dosing") or "").strip()
    )
    return {
        "chapters_total": len(units),
        "chapters_completed": sum(1 for u in units if u["status"] == "completed_validated"),
        "chapters_in_progress": sum(1 for u in units if u["status"] == "in_progress"),
        "active_ingredients_total": len(ings),
        "validated_monographs": len(validated_full),
        "validated_with_adult_dosing": dosed_val,
        "validated_without_adult_dosing": len(validated_full) - dosed_val,
        "cross_ref_stubs": sum(
            1 for d in ings if d["monograph_status"] == "stub_from_cross_reference"
        ),
        "extracted_pending_review": sum(
            1 for d in ings if d["validation_status"] == "extracted_pending_review"
        ),
        "dosing_source_counts": dict(
            Counter(
                (d.get("dosing_source") or "Goodman 14e")
                if (d.get("guardia_adult_dosing") or "").strip()
                else None
                for d in ings
            )
        ),
        "families_total": len(fams),
        "families_stubs": sum(1 for f in fams if f.get("validation_status") == "cross_ref_stub"),
        "interactions": len(ints),
        "patient_context_rules": len(ctxs),
        "adverse_reactions": len(adrs),
        "therapeutic_alternatives": len(alts),
        "presentations": len(pres),
        "approved_published_in_migration": 0,
    }


def _int_semantic_key(it: dict) -> tuple:
    if it["target_type"] == "drug":
        a, b = sorted([it["drug_a_id"], it["target_drug_id"]])
        return ("drug", a, b, it["interaction_type"])
    return ("family", it["drug_a_id"], it["target_family_id"], it["interaction_type"])


def _ctx_semantic_key(cr: dict) -> tuple:
    tgt = cr["drug_id"] if cr["applies_to_type"] == "drug" else cr["family_id"]
    return (tgt, cr["context_domain"], cr["condition_key"])


def _alt_semantic_key(al: dict) -> tuple:
    return (al["problematic_drug_id"], al["blocking_scenario_key"], al["alternative_drug_id"])


def main() -> int:
    existing_fams = _load("families.json")
    existing_ings = _load("active_ingredients.json")
    existing_ints = _load("interactions.json")
    existing_ctxs = _load("patient_context_rules.json")
    existing_adrs = _load("adverse_reactions.json")
    existing_alts = _load("therapeutic_alternatives.json")
    existing_pres = _load("presentations.json")
    inventory = json.loads(INVENTORY_JSON.read_text(encoding="utf-8"))

    before_counts = _snapshot_counts(
        existing_ings, existing_fams, existing_ints, existing_ctxs,
        existing_adrs, existing_alts, existing_pres, inventory["units"],
    )

    fam_by_id = {f["id"]: f for f in existing_fams}
    ing_by_id = {d["id"]: d for d in existing_ings}
    int_by_id = {r["id"]: r for r in existing_ints}
    ctx_by_id = {r["id"]: r for r in existing_ctxs}
    adr_by_id = {r["id"]: r for r in existing_adrs}
    alt_by_id = {r["id"]: r for r in existing_alts}

    seen_int_sem = {_int_semantic_key(r) for r in existing_ints}
    seen_ctx_sem = {_ctx_semantic_key(r) for r in existing_ctxs}
    seen_alt_sem = {_alt_semantic_key(r) for r in existing_alts}

    touched_fam_ids: set[str] = set()
    touched_ing_ids: set[str] = set()
    added_int_ids: list[str] = []
    added_ctx_ids: list[str] = []
    added_adr_ids: list[str] = []
    added_alt_ids: list[str] = []
    dropped_duplicates: list[dict] = []

    for area_name, mod in AREA_MODULES:
        for f in getattr(mod, "FAMILIES", []):
            fid = f["id"]
            if fid in fam_by_id and fam_by_id[fid].get("validation_status") != "cross_ref_stub":
                raise RuntimeError(f"[{area_name}] Unexpected overwrite of non-stub family {fid}")
            fam_by_id[fid] = f
            touched_fam_ids.add(fid)

        for d in getattr(mod, "INGREDIENTS", []):
            did = d["id"]
            if did in ing_by_id and ing_by_id[did].get("monograph_status") != "stub_from_cross_reference":
                raise RuntimeError(f"[{area_name}] Unexpected overwrite of non-stub drug {did}")
            if d["primary_chapter_id"] in COMPLETED_IMMUTABLE_CHAPTERS:
                raise RuntimeError(
                    f"[{area_name}] {did} cannot use already-completed chapter {d['primary_chapter_id']}"
                )
            ing_by_id[did] = d
            touched_ing_ids.add(did)

        for it in getattr(mod, "INTERACTIONS", []):
            if it["source_chapter_id"] in COMPLETED_IMMUTABLE_CHAPTERS:
                raise RuntimeError(
                    f"[{area_name}] Interaction {it['id']} cites completed chapter {it['source_chapter_id']}"
                )
            skey = _int_semantic_key(it)
            if skey in seen_int_sem:
                dropped_duplicates.append({"table": "interactions", "id": it["id"], "key": list(skey)})
                continue
            if it["id"] in int_by_id:
                raise RuntimeError(f"[{area_name}] Duplicate interaction ID {it['id']}")
            seen_int_sem.add(skey)
            int_by_id[it["id"]] = it
            added_int_ids.append(it["id"])

        for cr in getattr(mod, "CONTEXT_RULES", []):
            if cr["source_chapter_id"] in COMPLETED_IMMUTABLE_CHAPTERS:
                raise RuntimeError(
                    f"[{area_name}] Context rule {cr['id']} cites completed chapter {cr['source_chapter_id']}"
                )
            skey = _ctx_semantic_key(cr)
            if skey in seen_ctx_sem:
                dropped_duplicates.append({"table": "context_rules", "id": cr["id"], "key": list(skey)})
                continue
            if cr["id"] in ctx_by_id:
                raise RuntimeError(f"[{area_name}] Duplicate context rule ID {cr['id']}")
            seen_ctx_sem.add(skey)
            ctx_by_id[cr["id"]] = cr
            added_ctx_ids.append(cr["id"])

        for adr in getattr(mod, "ADVERSE_REACTIONS", []):
            if adr["source_chapter_id"] in COMPLETED_IMMUTABLE_CHAPTERS:
                raise RuntimeError(
                    f"[{area_name}] ADR {adr['id']} cites completed chapter {adr['source_chapter_id']}"
                )
            if adr["id"] in adr_by_id:
                raise RuntimeError(f"[{area_name}] Duplicate ADR ID {adr['id']}")
            adr_by_id[adr["id"]] = adr
            added_adr_ids.append(adr["id"])

        for alt in getattr(mod, "THERAPEUTIC_ALTERNATIVES", []):
            if alt["source_chapter_id"] in COMPLETED_IMMUTABLE_CHAPTERS:
                raise RuntimeError(
                    f"[{area_name}] Alternative {alt['id']} cites completed chapter {alt['source_chapter_id']}"
                )
            skey = _alt_semantic_key(alt)
            if skey in seen_alt_sem:
                dropped_duplicates.append({"table": "therapeutic_alternatives", "id": alt["id"], "key": list(skey)})
                continue
            if alt["id"] in alt_by_id:
                raise RuntimeError(f"[{area_name}] Duplicate alt ID {alt['id']}")
            seen_alt_sem.add(skey)
            alt_by_id[alt["id"]] = alt
            added_alt_ids.append(alt["id"])

    merged_fams = sorted(fam_by_id.values(), key=lambda r: r["id"])
    merged_ings = sorted(ing_by_id.values(), key=lambda r: r["id"])
    merged_ints = sorted(int_by_id.values(), key=lambda r: r["id"])
    merged_ctxs = sorted(ctx_by_id.values(), key=lambda r: r["id"])
    merged_adrs = sorted(adr_by_id.values(), key=lambda r: r["id"])
    merged_alts = sorted(alt_by_id.values(), key=lambda r: r["id"])

    # Update chapter statuses: NEVER mark partially populated Top-181 chapters as completed_validated
    touched_chapters: set[str] = set()
    for d in merged_ings:
        if d["id"] in touched_ing_ids:
            touched_chapters.add(d["primary_chapter_id"])
    for lst in (merged_ints, merged_ctxs, merged_adrs, merged_alts):
        for r in lst:
            if r["source_chapter_id"] not in COMPLETED_IMMUTABLE_CHAPTERS and r["source_chapter_id"] != "APP-02":
                touched_chapters.add(r["source_chapter_id"])
    # Also include CH-29/CH-31/CH-33 if pending rows exist
    for r in merged_ings:
        if r["primary_chapter_id"] not in COMPLETED_IMMUTABLE_CHAPTERS:
            touched_chapters.add(r["primary_chapter_id"])

    changed_unit_ids: set[str] = set()
    for u in inventory["units"]:
        uid = u["id"]
        if uid in COMPLETED_IMMUTABLE_CHAPTERS or uid == "APP-02":
            # Only note if APP-02 interactions increased
            if uid == "APP-02":
                changed_unit_ids.add(uid)
            continue
        if uid in touched_chapters:
            u["status"] = "in_progress"
            d_cnt = sum(1 for d in merged_ings if d["primary_chapter_id"] == uid and d["monograph_status"] == "validated_monograph")
            u["validation_notes"] = (
                f"Extracción parcial verificada en Goodman & Gilman 14e (PR Top-181 uso frecuente): "
                f"{d_cnt} principios activos validados cargados en pending_clinical_approval; "
                f"capítulo en progreso hasta completar el inventario total del capítulo."
            )
            changed_unit_ids.add(uid)

    _save("families.json", merged_fams)
    _save("active_ingredients.json", merged_ings)
    _save("interactions.json", merged_ints)
    _save("patient_context_rules.json", merged_ctxs)
    _save("adverse_reactions.json", merged_adrs)
    _save("therapeutic_alternatives.json", merged_alts)
    INVENTORY_JSON.write_text(json.dumps(inventory, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Run validator + seed export (keeps master_inventory.json, MASTER_INVENTORY.md, seed_clinical_vademecum.sql in sync)
    rc = vv.validate_and_export()
    if rc != 0:
        raise RuntimeError(f"validate_vademecum failed with exit code {rc}")

    # Reload recomputed inventory
    inventory = json.loads(INVENTORY_JSON.read_text(encoding="utf-8"))
    after_counts = _snapshot_counts(
        merged_ings, merged_fams, merged_ints, merged_ctxs,
        merged_adrs, merged_alts, existing_pres, inventory["units"],
    )

    if after_counts["cross_ref_stubs"] != 0:
        raise RuntimeError(f"Expected 0 remaining stubs, got {after_counts['cross_ref_stubs']}")

    # Topologically order changed/added families so parent inserts before child
    fam_map = {f["id"]: f for f in merged_fams}
    ordered_touched_fams: list[dict] = []
    visited_f: set[str] = set()

    def _visit_touched_fam(fid: str) -> None:
        if fid in visited_f:
            return
        row = fam_map[fid]
        parent = row.get("parent_family_id")
        if parent and parent in touched_fam_ids and parent in fam_map:
            _visit_touched_fam(parent)
        visited_f.add(fid)
        ordered_touched_fams.append(row)

    for fid in sorted(touched_fam_ids):
        _visit_touched_fam(fid)

    # Generate idempotent delta migration SQL using exact validate_vademecum formatting & hashes
    sql_lines = [
        "-- Vademecum Clinical Expansion — Top 181 Frequent-Use Drugs (91 Upgraded Stubs + 88 New Monographs)",
        "-- Source: Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
        "-- Note: Dipirona / Metamizol excluded as verified absent from Goodman & Gilman 14e (reported gap).",
        "-- GOVERNANCE GUARD: Every inserted/updated row defaults to publication_status = 'pending_clinical_approval'.",
        "-- 0 rows are approved or published by this migration; partial chapters remain status = 'in_progress'.",
        "",
        "BEGIN;",
        "",
    ]

    for u in inventory["units"]:
        if u["id"] not in changed_unit_ids:
            continue
        ch_hash = vv.compute_content_hash({
            "id": u["id"], "status": u["status"], "drugs": u["drugs_extracted"],
            "int": u["interactions_count"], "ctx": u["context_rules_count"],
            "adr": u["adverse_rx_count"], "alt": u["alternatives_count"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_chapters "
            "(id, chapter_number, is_appendix, title, pdf_page_start, pdf_page_end, guardia_wave, guardia_domains, status, "
            "drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count, validation_notes, bibliographic_ref, "
            "publication_status, content_hash) VALUES ("
            f"{vv.sql_str(u['id'])}, {u['chapter_number'] if u['chapter_number'] is not None else 'NULL'}, "
            f"{'true' if u['is_appendix'] else 'false'}, {vv.sql_str(u['title'])}, {u['pdf_page_start']}, {u['pdf_page_end']}, "
            f"{vv.sql_str(u['guardia_wave'])}, {vv.sql_text_array(u['guardia_domains'])}, {vv.sql_str(u['status'])}, "
            f"{u['drugs_extracted']}, {u['interactions_count']}, {u['context_rules_count']}, {u['adverse_rx_count']}, {u['alternatives_count']}, "
            f"{vv.sql_str(u.get('validation_notes'))}, {vv.sql_str(u['bibliographic_ref'])}, "
            f"'pending_clinical_approval', {vv.sql_str(ch_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, drugs_extracted = EXCLUDED.drugs_extracted, "
            "interactions_count = EXCLUDED.interactions_count, context_rules_count = EXCLUDED.context_rules_count, "
            "adverse_rx_count = EXCLUDED.adverse_rx_count, alternatives_count = EXCLUDED.alternatives_count, "
            f"validation_notes = EXCLUDED.validation_notes, {vv.sql_pub_guard('vademecum_chapters')}, updated_at = now();"
        )

    for f in ordered_touched_fams:
        domain = f.get("clinical_domain") or vv.FAMILY_DOMAIN_MAP.get(f["id"], "general")
        fam_hash = vv.compute_content_hash({
            "name_es": f["name_es"], "parent": f.get("parent_family_id"), "domain": domain,
            "moa": f["mechanism_of_action"], "alerts": f["class_guardia_alerts"],
            "cross": f["cross_reactivity_notes"], "val": f["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_drug_families "
            "(id, name_es, parent_family_id, source_chapter_id, source_pages, category, clinical_domain, mechanism_of_action, "
            "class_guardia_alerts, cross_reactivity_notes, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(f['id'])}, {vv.sql_str(f['name_es'])}, {vv.sql_str(f.get('parent_family_id'))}, "
            f"{vv.sql_str(f['source_chapter_id'])}, {vv.sql_str(f['source_pages'])}, {vv.sql_str(f['category'])}, {vv.sql_str(domain)}, "
            f"{vv.sql_str(f['mechanism_of_action'])}, {vv.sql_text_array(f['class_guardia_alerts'])}, "
            f"{vv.sql_str(f['cross_reactivity_notes'])}, {vv.sql_str(f['evidence_level'])}, "
            f"{vv.sql_str(f['bibliographic_ref'])}, {vv.sql_str(f['validation_status'])}, 'pending_clinical_approval', {vv.sql_str(fam_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET name_es = EXCLUDED.name_es, parent_family_id = EXCLUDED.parent_family_id, "
            "source_pages = EXCLUDED.source_pages, category = EXCLUDED.category, "
            "clinical_domain = EXCLUDED.clinical_domain, mechanism_of_action = EXCLUDED.mechanism_of_action, "
            "class_guardia_alerts = EXCLUDED.class_guardia_alerts, cross_reactivity_notes = EXCLUDED.cross_reactivity_notes, "
            "evidence_level = EXCLUDED.evidence_level, bibliographic_ref = EXCLUDED.bibliographic_ref, "
            f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_drug_families')}, updated_at = now();"
        )

    for d in merged_ings:
        if d["id"] not in touched_ing_ids:
            continue
        d_has_dose = bool((d.get("guardia_adult_dosing") or "").strip())
        d_dosing_src = (d.get("dosing_source") or "Goodman 14e") if d_has_dose else None
        ing_hash = vv.compute_content_hash({
            "inn_es": d["inn_es"], "dcb_pt": d.get("dcb_pt"), "family": d.get("family_id"),
            "status": d["monograph_status"], "moa": d["mechanism_of_action"],
            "dosing": d.get("guardia_adult_dosing"), "renal": d["renal_adjustment_summary"],
            "hep": d["hepatic_adjustment_summary"], "preg": d["pregnancy_lactation_summary"],
            "val": d["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_active_ingredients "
            "(id, inn_es, inn_en, dcb_pt, synonyms, family_id, category, primary_chapter_id, source_pages, "
            "monograph_status, guardia_priority, guardia_clinical_indications, mechanism_of_action, "
            "atc_code, snomed_concept_id, pk_oral_bioavailability, pk_half_life, pk_protein_binding, metabolism_pathway, elimination_route, "
            "guardia_adult_dosing, dosing_source, renal_adjustment_summary, hepatic_adjustment_summary, pregnancy_lactation_summary, "
            "evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(d['id'])}, {vv.sql_str(d['inn_es'])}, {vv.sql_str(d['inn_en'])}, {vv.sql_str(d.get('dcb_pt'))}, "
            f"{vv.sql_text_array(d.get('synonyms'))}, {vv.sql_str(d.get('family_id'))}, {vv.sql_str(d['category'])}, "
            f"{vv.sql_str(d['primary_chapter_id'])}, {vv.sql_str(d['source_pages'])}, {vv.sql_str(d['monograph_status'])}, "
            f"{vv.sql_str(d['guardia_priority'])}, {vv.sql_text_array(d.get('guardia_clinical_indications'))}, "
            f"{vv.sql_str(d['mechanism_of_action'])}, {vv.sql_str(d.get('atc_code'))}, {vv.sql_str(d.get('snomed_concept_id'))}, "
            f"{vv.sql_str(d.get('pk_oral_bioavailability'))}, {vv.sql_str(d.get('pk_half_life'))}, "
            f"{vv.sql_str(d.get('pk_protein_binding'))}, {vv.sql_str(d['metabolism_pathway'])}, {vv.sql_str(d['elimination_route'])}, "
            f"{vv.sql_str(d.get('guardia_adult_dosing'))}, {vv.sql_str(d_dosing_src)}, {vv.sql_str(d['renal_adjustment_summary'])}, "
            f"{vv.sql_str(d['hepatic_adjustment_summary'])}, {vv.sql_str(d['pregnancy_lactation_summary'])}, "
            f"{vv.sql_str(d['evidence_level'])}, {vv.sql_str(d['bibliographic_ref'])}, {vv.sql_str(d['validation_status'])}, "
            f"'pending_clinical_approval', {vv.sql_str(ing_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET inn_es = EXCLUDED.inn_es, inn_en = EXCLUDED.inn_en, "
            "dcb_pt = EXCLUDED.dcb_pt, synonyms = EXCLUDED.synonyms, "
            "monograph_status = EXCLUDED.monograph_status, family_id = EXCLUDED.family_id, "
            "category = EXCLUDED.category, primary_chapter_id = EXCLUDED.primary_chapter_id, source_pages = EXCLUDED.source_pages, "
            "guardia_priority = EXCLUDED.guardia_priority, guardia_clinical_indications = EXCLUDED.guardia_clinical_indications, "
            "atc_code = EXCLUDED.atc_code, snomed_concept_id = EXCLUDED.snomed_concept_id, "
            "mechanism_of_action = EXCLUDED.mechanism_of_action, pk_oral_bioavailability = EXCLUDED.pk_oral_bioavailability, "
            "pk_half_life = EXCLUDED.pk_half_life, pk_protein_binding = EXCLUDED.pk_protein_binding, "
            "metabolism_pathway = EXCLUDED.metabolism_pathway, elimination_route = EXCLUDED.elimination_route, "
            "guardia_adult_dosing = COALESCE(EXCLUDED.guardia_adult_dosing, public.vademecum_active_ingredients.guardia_adult_dosing), "
            "dosing_source = COALESCE(EXCLUDED.dosing_source, public.vademecum_active_ingredients.dosing_source), "
            "renal_adjustment_summary = EXCLUDED.renal_adjustment_summary, "
            "hepatic_adjustment_summary = EXCLUDED.hepatic_adjustment_summary, pregnancy_lactation_summary = EXCLUDED.pregnancy_lactation_summary, "
            "evidence_level = EXCLUDED.evidence_level, bibliographic_ref = EXCLUDED.bibliographic_ref, "
            f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_active_ingredients')}, updated_at = now();"
        )

    added_int_set = set(added_int_ids)
    for it in merged_ints:
        if it["id"] not in added_int_set:
            continue
        int_hash = vv.compute_content_hash({
            "sev": it["severity_tier"], "cons": it["clinical_consequence"],
            "act": it["action_now"], "mon": it["monitoring_required"],
            "mech": it["mechanism"], "alt": it.get("justified_alternatives", []),
            "val": it["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_drug_interactions "
            "(id, source_chapter_id, source_pages, source_section, drug_a_id, target_type, target_drug_id, target_family_id, "
            "interaction_type, severity_tier, clinical_consequence, onset_window, action_now, monitoring_required, "
            "patient_risk_modifiers, mechanism, aucr_or_magnitude, evidence_level, justified_alternatives, bibliographic_ref, "
            "validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(it['id'])}, {vv.sql_str(it['source_chapter_id'])}, {vv.sql_str(it['source_pages'])}, {vv.sql_str(it['source_section'])}, "
            f"{vv.sql_str(it['drug_a_id'])}, {vv.sql_str(it['target_type'])}, {vv.sql_str(it.get('target_drug_id'))}, {vv.sql_str(it.get('target_family_id'))}, "
            f"{vv.sql_str(it['interaction_type'])}, {vv.sql_str(it['severity_tier'])}, {vv.sql_str(it['clinical_consequence'])}, "
            f"{vv.sql_str(it['onset_window'])}, {vv.sql_str(it['action_now'])}, {vv.sql_str(it['monitoring_required'])}, "
            f"{vv.sql_text_array(it.get('patient_risk_modifiers'))}, {vv.sql_str(it['mechanism'])}, {vv.sql_str(it.get('aucr_or_magnitude'))}, "
            f"{vv.sql_str(it['evidence_level'])}, {vv.sql_jsonb(it.get('justified_alternatives', []))}, "
            f"{vv.sql_str(it['bibliographic_ref'])}, {vv.sql_str(it['validation_status'])}, 'pending_clinical_approval', {vv.sql_str(int_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET severity_tier = EXCLUDED.severity_tier, clinical_consequence = EXCLUDED.clinical_consequence, "
            "action_now = EXCLUDED.action_now, monitoring_required = EXCLUDED.monitoring_required, mechanism = EXCLUDED.mechanism, "
            "justified_alternatives = EXCLUDED.justified_alternatives, validation_status = EXCLUDED.validation_status, "
            f"{vv.sql_pub_guard('vademecum_drug_interactions')}, updated_at = now();"
        )

    added_ctx_set = set(added_ctx_ids)
    for cr in merged_ctxs:
        if cr["id"] not in added_ctx_set:
            continue
        pred = vv.derive_context_predicate(cr)
        cr_hash = vv.compute_content_hash({
            "sev": cr["severity_tier"], "thresh": cr["threshold_spec"],
            "dose": cr["dose_adjustment_rule"], "act": cr["action_now"],
            "pred": pred, "val": cr["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_patient_context_rules "
            "(id, source_chapter_id, source_pages, source_section, applies_to_type, drug_id, family_id, context_domain, "
            "condition_key, condition_label_es, threshold_spec, rule_metric, rule_operator, rule_min_value, rule_max_value, "
            "match_clinical_flags, match_allergy_classes, cie10_codes, snomed_concept_ids, "
            "severity_tier, clinical_consequence, mechanism, dose_adjustment_rule, action_now, monitoring_required, "
            "cross_reactivity_evidence, justified_alternatives, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(cr['id'])}, {vv.sql_str(cr['source_chapter_id'])}, {vv.sql_str(cr['source_pages'])}, {vv.sql_str(cr['source_section'])}, "
            f"{vv.sql_str(cr['applies_to_type'])}, {vv.sql_str(cr.get('drug_id'))}, {vv.sql_str(cr.get('family_id'))}, {vv.sql_str(cr['context_domain'])}, "
            f"{vv.sql_str(cr['condition_key'])}, {vv.sql_str(cr['condition_label_es'])}, {vv.sql_str(cr['threshold_spec'])}, "
            f"{vv.sql_str(pred['rule_metric'])}, {vv.sql_str(pred['rule_operator'])}, {vv.sql_num(pred['rule_min_value'])}, {vv.sql_num(pred['rule_max_value'])}, "
            f"{vv.sql_text_array(pred['match_clinical_flags'])}, {vv.sql_text_array(pred['match_allergy_classes'])}, "
            f"{vv.sql_text_array(pred['cie10_codes'])}, {vv.sql_text_array(pred['snomed_concept_ids'])}, "
            f"{vv.sql_str(cr['severity_tier'])}, {vv.sql_str(cr['clinical_consequence'])}, {vv.sql_str(cr['mechanism'])}, "
            f"{vv.sql_str(cr['dose_adjustment_rule'])}, {vv.sql_str(cr['action_now'])}, {vv.sql_str(cr['monitoring_required'])}, "
            f"{vv.sql_str(cr.get('cross_reactivity_evidence'))}, {vv.sql_jsonb(cr.get('justified_alternatives', []))}, "
            f"{vv.sql_str(cr['evidence_level'])}, {vv.sql_str(cr['bibliographic_ref'])}, {vv.sql_str(cr['validation_status'])}, "
            f"'pending_clinical_approval', {vv.sql_str(cr_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET rule_metric = EXCLUDED.rule_metric, rule_operator = EXCLUDED.rule_operator, "
            "rule_min_value = EXCLUDED.rule_min_value, rule_max_value = EXCLUDED.rule_max_value, "
            "match_clinical_flags = EXCLUDED.match_clinical_flags, match_allergy_classes = EXCLUDED.match_allergy_classes, "
            "cie10_codes = EXCLUDED.cie10_codes, snomed_concept_ids = EXCLUDED.snomed_concept_ids, "
            "severity_tier = EXCLUDED.severity_tier, threshold_spec = EXCLUDED.threshold_spec, "
            "dose_adjustment_rule = EXCLUDED.dose_adjustment_rule, action_now = EXCLUDED.action_now, "
            f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_patient_context_rules')}, updated_at = now();"
        )

    added_adr_set = set(added_adr_ids)
    for adr in merged_adrs:
        if adr["id"] not in added_adr_set:
            continue
        adr_hash = vv.compute_content_hash({
            "tier": adr["guardia_alert_tier"], "act": adr["action_now"], "val": adr["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_adverse_reactions "
            "(id, source_chapter_id, source_pages, applies_to_type, drug_id, family_id, organ_system, reaction_name_es, "
            "guardia_alert_tier, clinical_presentation, mechanism, predisposing_factors, action_now, evidence_level, "
            "bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(adr['id'])}, {vv.sql_str(adr['source_chapter_id'])}, {vv.sql_str(adr['source_pages'])}, {vv.sql_str(adr['applies_to_type'])}, "
            f"{vv.sql_str(adr.get('drug_id'))}, {vv.sql_str(adr.get('family_id'))}, {vv.sql_str(adr['organ_system'])}, {vv.sql_str(adr['reaction_name_es'])}, "
            f"{vv.sql_str(adr['guardia_alert_tier'])}, {vv.sql_str(adr['clinical_presentation'])}, {vv.sql_str(adr['mechanism'])}, "
            f"{vv.sql_text_array(adr.get('predisposing_factors'))}, {vv.sql_str(adr['action_now'])}, {vv.sql_str(adr['evidence_level'])}, "
            f"{vv.sql_str(adr['bibliographic_ref'])}, {vv.sql_str(adr['validation_status'])}, 'pending_clinical_approval', {vv.sql_str(adr_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET guardia_alert_tier = EXCLUDED.guardia_alert_tier, action_now = EXCLUDED.action_now, "
            f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_adverse_reactions')}, updated_at = now();"
        )

    added_alt_set = set(added_alt_ids)
    for alt in merged_alts:
        if alt["id"] not in added_alt_set:
            continue
        alt_hash = vv.compute_content_hash({
            "just": alt["clinical_justification"], "adv": alt["metabolic_or_safety_advantage"],
            "cross": alt["cross_reactivity_status"], "val": alt["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_therapeutic_alternatives "
            "(id, source_chapter_id, source_pages, problematic_drug_id, blocking_scenario_key, blocking_scenario_es, "
            "alternative_drug_id, clinical_justification, metabolic_or_safety_advantage, cross_reactivity_status, "
            "residual_risks_and_limits, evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(alt['id'])}, {vv.sql_str(alt['source_chapter_id'])}, {vv.sql_str(alt['source_pages'])}, "
            f"{vv.sql_str(alt['problematic_drug_id'])}, {vv.sql_str(alt['blocking_scenario_key'])}, {vv.sql_str(alt['blocking_scenario_es'])}, "
            f"{vv.sql_str(alt['alternative_drug_id'])}, {vv.sql_str(alt['clinical_justification'])}, {vv.sql_str(alt['metabolic_or_safety_advantage'])}, "
            f"{vv.sql_str(alt['cross_reactivity_status'])}, {vv.sql_str(alt['residual_risks_and_limits'])}, "
            f"{vv.sql_str(alt['evidence_level'])}, {vv.sql_str(alt['bibliographic_ref'])}, {vv.sql_str(alt['validation_status'])}, "
            f"'pending_clinical_approval', {vv.sql_str(alt_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET clinical_justification = EXCLUDED.clinical_justification, "
            "metabolic_or_safety_advantage = EXCLUDED.metabolic_or_safety_advantage, cross_reactivity_status = EXCLUDED.cross_reactivity_status, "
            f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_therapeutic_alternatives')}, updated_at = now();"
        )

    sql_lines.extend(["", "COMMIT;", ""])
    MIGRATION_PATH.write_text("\n".join(sql_lines), encoding="utf-8")

    # Documented drugs without Goodman 14e numeric adult dosing
    null_dosing_drugs = [
        {
            "id": d["id"],
            "inn_es": d["inn_es"],
            "primary_chapter_id": d["primary_chapter_id"],
            "source_pages": d["source_pages"],
        }
        for d in merged_ings
        if d["monograph_status"] == "validated_monograph"
        and d["validation_status"] == "validated"
        and not (d.get("guardia_adult_dosing") or "").strip()
    ]

    audit_payload = {
        "audit_id": "TOP181-USO-FRECUENTE",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
        "before_counts": before_counts,
        "after_counts": after_counts,
        "upgraded_or_added_drugs_count": len(touched_ing_ids),
        "upgraded_or_added_families_count": len(touched_fam_ids),
        "added_interactions_count": len(added_int_ids),
        "added_context_rules_count": len(added_ctx_ids),
        "added_adverse_reactions_count": len(added_adr_ids),
        "added_alternatives_count": len(added_alt_ids),
        "dropped_duplicate_pairs_or_keys": dropped_duplicates,
        "touched_partial_chapters": sorted(uid for uid in changed_unit_ids if uid != "APP-02"),
        "known_source_gaps": KNOWN_SOURCE_GAPS,
        "validated_drugs_without_numeric_adult_dosing_count": len(null_dosing_drugs),
        "validated_drugs_without_numeric_adult_dosing": null_dosing_drugs,
        "migration_file": str(MIGRATION_PATH.relative_to(ROOT_DIR)),
    }
    CHAPTERS_DIR.mkdir(parents=True, exist_ok=True)
    (CHAPTERS_DIR / "TOP181-USO-FRECUENTE.audit.json").write_text(
        json.dumps(audit_payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps({
        "before": before_counts,
        "after": after_counts,
        "dropped_dups": len(dropped_duplicates),
        "null_dosing_validated": len(null_dosing_drugs),
        "migration": str(MIGRATION_PATH.relative_to(ROOT_DIR)),
    }, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
