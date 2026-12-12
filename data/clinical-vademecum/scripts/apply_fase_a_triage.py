#!/usr/bin/env python3
"""
Fase A Triage & Review Closure:
- Adds DRG-DIPIRONA (ANVISA bula / ANMAT prospecto) + 3 interactions, 2 context rules, 2 ADRs.
- Completes adult dosing for DRG-TEICOPLANINA and DRG-NORFLOXACINA (WHERE guardia_adult_dosing IS NULL).
- Records explicit closure reasons for the 6 closed-without-dosing Fase A huecos.
- Resolves and validates the 4 extracted_pending_review cardiovascular monographs
  (DRG-CARVEDILOL, DRG-DILTIAZEM, DRG-EPLERENONA, DRG-NITROGLICERINA) and their 14 child rows.
- Runs validate_vademecum.py and generates the idempotent SQL migration
  supabase/migrations/20261212120000_vademecum_fase_a_triage_and_review_closure.sql
  plus audit artifacts (FASE-A-TRIAGE-CLOSURE.audit.json and updated PUBLICACION.audit.json).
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
MIGRATION_PATH = (
    ROOT_DIR
    / "supabase"
    / "migrations"
    / "20261212120000_vademecum_fase_a_triage_and_review_closure.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import validate_vademecum as vv  # noqa: E402
from fase_a_triage_data import (  # noqa: E402
    CTX_WIN_001_OVERRIDES,
    DIPIRONA_ADRS,
    DIPIRONA_CONTEXT_RULES,
    DIPIRONA_INGREDIENT,
    DIPIRONA_INTERACTIONS,
    FASE_A_CLOSED_WITHOUT_DOSING,
    FASE_A_DOSING_UPDATES,
    REVIEW_CLOSURE_INGREDIENTS,
)

DOSE_SQL_PATTERN = (
    r"[0-9]+([.,][0-9]+)?[[:space:]]*"
    r"(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)"
    r"([^[:alpha:]]|$)"
)
CURATOR = "Eduardo Marques"
LEGACY_17_IDS = [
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


def _upsert_by_id(rows: list[dict], item: dict) -> None:
    for idx, existing in enumerate(rows):
        if existing["id"] == item["id"]:
            rows[idx] = dict(item)
            return
    rows.append(dict(item))


def _clean_review_ref(val: str) -> str:
    return (
        val.replace(" [EXTRACTED_REVIEW_REQUIRED].", ".")
        .replace(" [EXTRACTED_REVIEW_REQUIRED]", "")
        .replace(" [Windows pilot: EXTRACTED_REVIEW_REQUIRED].", ".")
        .replace(" [Windows pilot: EXTRACTED_REVIEW_REQUIRED]", "")
        .strip()
    )
def _ing_hash(row: dict) -> str:
    return vv.compute_content_hash({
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


def main() -> int:
    ing_path = TABLES_DIR / "active_ingredients.json"
    int_path = TABLES_DIR / "interactions.json"
    ctx_path = TABLES_DIR / "patient_context_rules.json"
    adr_path = TABLES_DIR / "adverse_reactions.json"

    ingredients: list[dict] = json.loads(ing_path.read_text(encoding="utf-8"))
    interactions: list[dict] = json.loads(int_path.read_text(encoding="utf-8"))
    context_rules: list[dict] = json.loads(ctx_path.read_text(encoding="utf-8"))
    adrs: list[dict] = json.loads(adr_path.read_text(encoding="utf-8"))

    # 1. Upsert Dipirona + its validated child rows
    _upsert_by_id(ingredients, DIPIRONA_INGREDIENT)
    for item in DIPIRONA_INTERACTIONS:
        _upsert_by_id(interactions, item)
    for item in DIPIRONA_CONTEXT_RULES:
        _upsert_by_id(context_rules, item)
    for item in DIPIRONA_ADRS:
        _upsert_by_id(adrs, item)

    by_id = {r["id"]: r for r in ingredients}

    # 2. Apply Fase A adult dosing for Teicoplanina & Norfloxacina (never overwrite Goodman 14e)
    for upd in FASE_A_DOSING_UPDATES:
        did = upd["drug_id"]
        row = by_id[did]
        if row.get("dosing_source") == "Goodman 14e" and (row.get("guardia_adult_dosing") or "").strip():
            raise RuntimeError(f"Refusing to overwrite Goodman 14e dose on {did}")
        row["guardia_adult_dosing"] = upd["guardia_adult_dosing"]
        row["dosing_source"] = upd["dosing_source"]

    # 3. Ensure 6 closed-without-dosing Fase A huecos remain NULL dosing
    for closed in FASE_A_CLOSED_WITHOUT_DOSING:
        row = by_id[closed["drug_id"]]
        if (row.get("guardia_adult_dosing") or "").strip():
            raise RuntimeError(f"Expected NULL dosing on closed hueco {closed['drug_id']}")
        row["guardia_adult_dosing"] = None
        row["dosing_source"] = None

    # 4. Resolve and validate the 4 extracted_pending_review cardiovascular monographs
    review_ids = set()
    for rev in REVIEW_CLOSURE_INGREDIENTS:
        did = rev["id"]
        review_ids.add(did)
        row = by_id[did]
        for k, v in rev.items():
            if k in ("id", "approval_notes"):
                continue
            row[k] = v

    # 5. Validate all 14 extracted_pending_review child rows (INT-WIN-*, CTX-WIN-*, ADR-WIN-*)
    validated_int_ids: list[str] = []
    for it in interactions:
        if it["id"].startswith("INT-WIN-"):
            it["validation_status"] = "validated"
            it["bibliographic_ref"] = _clean_review_ref(it["bibliographic_ref"])
            validated_int_ids.append(it["id"])

    validated_ctx_ids: list[str] = []
    for cr in context_rules:
        if cr["id"].startswith("CTX-WIN-"):
            cr["validation_status"] = "validated"
            cr["bibliographic_ref"] = _clean_review_ref(cr["bibliographic_ref"])
            if cr["id"] == "CTX-WIN-001":
                cr.update(CTX_WIN_001_OVERRIDES)
            validated_ctx_ids.append(cr["id"])

    validated_adr_ids: list[str] = []
    for adr in adrs:
        if adr["id"].startswith("ADR-WIN-"):
            adr["validation_status"] = "validated"
            adr["bibliographic_ref"] = _clean_review_ref(adr["bibliographic_ref"])
            validated_adr_ids.append(adr["id"])

    ing_path.write_text(json.dumps(ingredients, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    int_path.write_text(json.dumps(interactions, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    ctx_path.write_text(json.dumps(context_rules, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    adr_path.write_text(json.dumps(adrs, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # 6. Run validate_vademecum to verify schema invariants and regenerate seed/inventory
    vv.ROOT = ROOT_DIR
    vv.DATA_DIR = DATA_DIR
    vv.TABLES_DIR = TABLES_DIR
    vv.SEED_SQL = ROOT_DIR / "supabase" / "seed_clinical_vademecum.sql"
    vv.INVENTORY_JSON = DATA_DIR / "master_inventory.json"
    vv.INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"
    rc = vv.validate_and_export()
    if rc != 0:
        return rc
    # 7. Generate idempotent SQL migration
    sql: list[str] = [
        "-- ============================================================================",
        "-- Migration: 20261212120000_vademecum_fase_a_triage_and_review_closure.sql",
        "-- Purpose:",
        "--   1) Widen dosing_source check constraint with regulatory Latin-American/EU labels",
        "--      ('ANVISA bula', 'ANMAT prospecto', 'EMA SmPC') aligned with patient FAQ sources.",
        "--   2) Add DRG-DIPIRONA (ANVISA bula / ANMAT prospecto) with interactions, context rules,",
        "--      and critical ADRs under CH-42.",
        "--   3) Close all 8 Fase A NULL-dosing huecos with explicit clinical triage:",
        "--      - Completed & published (2): DRG-TEICOPLANINA, DRG-NORFLOXACINA (ANVISA bula).",
        "--      - Closed without dosing & documented in approval_notes (6):",
        "--        DRG-SULFAMETOXAZOL (monoterapia -> DRG-COTRIMOXAZOL), DRG-CLOXACILINA (vet),",
        "--        DRG-ACIDO-NALIDIXICO (ANVISA 2017 / EMA 2019 withdrawal), DRG-BETRIXABAN",
        "--        (discontinued 2020), DRG-CIRAPARANTAG (phase III investigational),",
        "--        DRG-BACITRACINA (qualitative topical OTC; dose gate preserved).",
        "--   4) Resolve and validate the 4 extracted_pending_review cardiovascular monographs",
        "--      (DRG-CARVEDILOL, DRG-DILTIAZEM, DRG-EPLERENONA, DRG-NITROGLICERINA) and their",
        "--      14 child rows (INT-WIN-001..008, CTX-WIN-001..003, ADR-WIN-001..003).",
        "--   5) Publish the 7 newly dose-qualified validated monographs (275 -> 282) and",
        "--      recompute child publication strictly for validated rows linked to published drugs.",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 1) Widen chk_vademecum_dosing_source without loosening the adult numeric dose gate.",
        "ALTER TABLE public.vademecum_active_ingredients",
        "    DROP CONSTRAINT IF EXISTS chk_vademecum_dosing_source;",
        "",
        "ALTER TABLE public.vademecum_active_ingredients",
        "    ADD CONSTRAINT chk_vademecum_dosing_source",
        "    CHECK (dosing_source IS NULL OR dosing_source IN (",
        "        'Goodman 14e', 'FDA label', 'DailyMed', 'ANVISA bula', 'ANMAT prospecto', 'EMA SmPC'",
        "    ));",
        "",
        "-- 2) Upsert DRG-DIPIRONA (CH-42) and its validated clinical child rows.",
    ]

    dip = by_id["DRG-DIPIRONA"]
    dip_hash = _ing_hash(dip)
    sql.append(
        "INSERT INTO public.vademecum_active_ingredients "
        "(id, inn_es, inn_en, dcb_pt, synonyms, family_id, category, primary_chapter_id, source_pages, "
        "monograph_status, guardia_priority, guardia_clinical_indications, mechanism_of_action, "
        "atc_code, pk_oral_bioavailability, pk_half_life, pk_protein_binding, metabolism_pathway, elimination_route, "
        "guardia_adult_dosing, dosing_source, renal_adjustment_summary, hepatic_adjustment_summary, "
        "pregnancy_lactation_summary, evidence_level, bibliographic_ref, validation_status, publication_status, "
        "approval_notes, content_hash) VALUES ("
        f"{vv.sql_str(dip['id'])}, {vv.sql_str(dip['inn_es'])}, {vv.sql_str(dip['inn_en'])}, {vv.sql_str(dip.get('dcb_pt'))}, "
        f"{vv.sql_text_array(dip.get('synonyms'))}, {vv.sql_str(dip.get('family_id'))}, {vv.sql_str(dip['category'])}, "
        f"{vv.sql_str(dip['primary_chapter_id'])}, {vv.sql_str(dip['source_pages'])}, {vv.sql_str(dip['monograph_status'])}, "
        f"{vv.sql_str(dip['guardia_priority'])}, {vv.sql_text_array(dip.get('guardia_clinical_indications'))}, "
        f"{vv.sql_str(dip['mechanism_of_action'])}, {vv.sql_str(dip.get('atc_code'))}, "
        f"{vv.sql_str(dip.get('pk_oral_bioavailability'))}, {vv.sql_str(dip.get('pk_half_life'))}, "
        f"{vv.sql_str(dip.get('pk_protein_binding'))}, {vv.sql_str(dip['metabolism_pathway'])}, "
        f"{vv.sql_str(dip['elimination_route'])}, {vv.sql_str(dip['guardia_adult_dosing'])}, "
        f"{vv.sql_str(dip['dosing_source'])}, {vv.sql_str(dip['renal_adjustment_summary'])}, "
        f"{vv.sql_str(dip['hepatic_adjustment_summary'])}, {vv.sql_str(dip['pregnancy_lactation_summary'])}, "
        f"{vv.sql_str(dip['evidence_level'])}, {vv.sql_str(dip['bibliographic_ref'])}, 'validated', "
        "'pending_clinical_approval', "
        "'Alta Fase A (uso real AR/BR): ausente en Goodman 14e por ser texto EE. UU. ? monografia y dosis adulta desde ANVISA Bula Profissional Novalgina + ANMAT Novemina IF-2026-53815523-APN-DERM#ANMAT.', "
        f"{vv.sql_str(dip_hash)}) "
        "ON CONFLICT (id) DO UPDATE SET "
        "inn_es = EXCLUDED.inn_es, inn_en = EXCLUDED.inn_en, dcb_pt = EXCLUDED.dcb_pt, synonyms = EXCLUDED.synonyms, "
        "category = EXCLUDED.category, source_pages = EXCLUDED.source_pages, guardia_priority = EXCLUDED.guardia_priority, "
        "guardia_clinical_indications = EXCLUDED.guardia_clinical_indications, mechanism_of_action = EXCLUDED.mechanism_of_action, "
        "atc_code = EXCLUDED.atc_code, pk_oral_bioavailability = EXCLUDED.pk_oral_bioavailability, "
        "pk_half_life = EXCLUDED.pk_half_life, pk_protein_binding = EXCLUDED.pk_protein_binding, "
        "metabolism_pathway = EXCLUDED.metabolism_pathway, elimination_route = EXCLUDED.elimination_route, "
        "guardia_adult_dosing = EXCLUDED.guardia_adult_dosing, dosing_source = EXCLUDED.dosing_source, "
        "renal_adjustment_summary = EXCLUDED.renal_adjustment_summary, hepatic_adjustment_summary = EXCLUDED.hepatic_adjustment_summary, "
        "pregnancy_lactation_summary = EXCLUDED.pregnancy_lactation_summary, evidence_level = EXCLUDED.evidence_level, "
        "bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', "
        "approval_notes = EXCLUDED.approval_notes, content_hash = EXCLUDED.content_hash, updated_at = now();"
    )

    for it in DIPIRONA_INTERACTIONS:
        ih = vv.compute_content_hash({
            "sev": it["severity_tier"], "cons": it["clinical_consequence"],
            "act": it["action_now"], "mon": it["monitoring_required"],
            "mech": it["mechanism"], "alt": it.get("justified_alternatives", []),
            "val": it["validation_status"],
        })
        sql.append(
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
            f"{vv.sql_str(it['bibliographic_ref'])}, 'validated', 'pending_clinical_approval', {vv.sql_str(ih)}) "
            "ON CONFLICT (id) DO UPDATE SET severity_tier = EXCLUDED.severity_tier, clinical_consequence = EXCLUDED.clinical_consequence, "
            "action_now = EXCLUDED.action_now, monitoring_required = EXCLUDED.monitoring_required, mechanism = EXCLUDED.mechanism, "
            "bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();"
        )

    for cr in DIPIRONA_CONTEXT_RULES:
        pred = vv.derive_context_predicate(cr)
        ch = vv.compute_content_hash({
            "sev": cr["severity_tier"], "thresh": cr["threshold_spec"],
            "dose": cr["dose_adjustment_rule"], "act": cr["action_now"],
            "pred": pred, "val": cr["validation_status"],
        })
        sql.append(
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
            f"{vv.sql_str(cr['evidence_level'])}, {vv.sql_str(cr['bibliographic_ref'])}, 'validated', 'pending_clinical_approval', {vv.sql_str(ch)}) "
            "ON CONFLICT (id) DO UPDATE SET condition_key = EXCLUDED.condition_key, condition_label_es = EXCLUDED.condition_label_es, "
            "rule_metric = EXCLUDED.rule_metric, rule_operator = EXCLUDED.rule_operator, "
            "rule_min_value = EXCLUDED.rule_min_value, rule_max_value = EXCLUDED.rule_max_value, "
            "match_clinical_flags = EXCLUDED.match_clinical_flags, match_allergy_classes = EXCLUDED.match_allergy_classes, "
            "cie10_codes = EXCLUDED.cie10_codes, severity_tier = EXCLUDED.severity_tier, threshold_spec = EXCLUDED.threshold_spec, "
            "dose_adjustment_rule = EXCLUDED.dose_adjustment_rule, action_now = EXCLUDED.action_now, "
            "bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();"
        )

    for adr in DIPIRONA_ADRS:
        ah = vv.compute_content_hash({
            "tier": adr["guardia_alert_tier"], "act": adr["action_now"], "val": adr["validation_status"],
        })
        sql.append(
            "INSERT INTO public.vademecum_adverse_reactions "
            "(id, source_chapter_id, source_pages, applies_to_type, drug_id, family_id, organ_system, reaction_name_es, "
            "guardia_alert_tier, clinical_presentation, mechanism, predisposing_factors, action_now, evidence_level, "
            "bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(adr['id'])}, {vv.sql_str(adr['source_chapter_id'])}, {vv.sql_str(adr['source_pages'])}, {vv.sql_str(adr['applies_to_type'])}, "
            f"{vv.sql_str(adr.get('drug_id'))}, {vv.sql_str(adr.get('family_id'))}, {vv.sql_str(adr['organ_system'])}, {vv.sql_str(adr['reaction_name_es'])}, "
            f"{vv.sql_str(adr['guardia_alert_tier'])}, {vv.sql_str(adr['clinical_presentation'])}, {vv.sql_str(adr['mechanism'])}, "
            f"{vv.sql_text_array(adr.get('predisposing_factors'))}, {vv.sql_str(adr['action_now'])}, {vv.sql_str(adr['evidence_level'])}, "
            f"{vv.sql_str(adr['bibliographic_ref'])}, 'validated', 'pending_clinical_approval', {vv.sql_str(ah)}) "
            "ON CONFLICT (id) DO UPDATE SET guardia_alert_tier = EXCLUDED.guardia_alert_tier, action_now = EXCLUDED.action_now, "
            "bibliographic_ref = EXCLUDED.bibliographic_ref, validation_status = 'validated', content_hash = EXCLUDED.content_hash, updated_at = now();"
        )

    # Sync CH-42 chapter counts
    inv = json.loads((DATA_DIR / "master_inventory.json").read_text(encoding="utf-8"))
    ch42 = next(u for u in inv["units"] if u["id"] == "CH-42")
    sql.append("")
    sql.append(
        "UPDATE public.vademecum_chapters "
        f"SET drugs_extracted = {ch42['drugs_extracted']}, "
        f"interactions_count = {ch42['interactions_count']}, "
        f"context_rules_count = {ch42['context_rules_count']}, "
        f"adverse_rx_count = {ch42['adverse_rx_count']}, "
        "updated_at = now() "
        "WHERE id = 'CH-42';"
    )

    sql.extend(["", "-- 3) Complete adult dosing for Teicoplanina & Norfloxacina (strictly where NULL)."])
    for upd in FASE_A_DOSING_UPDATES:
        row = by_id[upd["drug_id"]]
        nh = _ing_hash(row)
        sql.append(
            "UPDATE public.vademecum_active_ingredients "
            f"SET guardia_adult_dosing = {vv.sql_str(row['guardia_adult_dosing'])}, "
            f"dosing_source = {vv.sql_str(row['dosing_source'])}, "
            f"approval_notes = {vv.sql_str(upd['approval_notes'])}, "
            f"content_hash = {vv.sql_str(nh)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(row['id'])} "
            "AND monograph_status = 'validated_monograph' "
            "AND validation_status = 'validated' "
            "AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL;"
        )

    sql.extend(["", "-- 4) Document explicit closure reasons for the 6 Fase A huecos kept outside publication."])
    for closed in FASE_A_CLOSED_WITHOUT_DOSING:
        sql.append(
            "UPDATE public.vademecum_active_ingredients "
            f"SET approval_notes = {vv.sql_str(closed['approval_notes'])}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(closed['drug_id'])} "
            "AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL "
            "AND publication_status = 'pending_clinical_approval';"
        )

    sql.extend(["", "-- 5) Resolve and validate the 4 extracted_pending_review cardiovascular monographs."])
    for rev in REVIEW_CLOSURE_INGREDIENTS:
        row = by_id[rev["id"]]
        nh = _ing_hash(row)
        sql.append(
            "UPDATE public.vademecum_active_ingredients "
            f"SET source_pages = {vv.sql_str(row['source_pages'])}, "
            f"guardia_clinical_indications = {vv.sql_text_array(row['guardia_clinical_indications'])}, "
            f"mechanism_of_action = {vv.sql_str(row['mechanism_of_action'])}, "
            f"pk_oral_bioavailability = {vv.sql_str(row['pk_oral_bioavailability'])}, "
            f"pk_half_life = {vv.sql_str(row['pk_half_life'])}, "
            f"pk_protein_binding = {vv.sql_str(row['pk_protein_binding'])}, "
            f"metabolism_pathway = {vv.sql_str(row['metabolism_pathway'])}, "
            f"elimination_route = {vv.sql_str(row['elimination_route'])}, "
            f"guardia_adult_dosing = {vv.sql_str(row['guardia_adult_dosing'])}, "
            f"dosing_source = {vv.sql_str(row['dosing_source'])}, "
            f"renal_adjustment_summary = {vv.sql_str(row['renal_adjustment_summary'])}, "
            f"hepatic_adjustment_summary = {vv.sql_str(row['hepatic_adjustment_summary'])}, "
            f"pregnancy_lactation_summary = {vv.sql_str(row['pregnancy_lactation_summary'])}, "
            f"bibliographic_ref = {vv.sql_str(row['bibliographic_ref'])}, "
            "validation_status = 'validated', "
            f"approval_notes = {vv.sql_str(rev['approval_notes'])}, "
            f"content_hash = {vv.sql_str(nh)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(row['id'])};"
        )

    sql.extend(["", "-- 6) Validate the 14 resolved child rows (INT-WIN-*, CTX-WIN-*, ADR-WIN-*)."])
    int_by_id = {x["id"]: x for x in interactions}
    for iid in validated_int_ids:
        it = int_by_id[iid]
        ih = vv.compute_content_hash({
            "sev": it["severity_tier"], "cons": it["clinical_consequence"],
            "act": it["action_now"], "mon": it["monitoring_required"],
            "mech": it["mechanism"], "alt": it.get("justified_alternatives", []),
            "val": it["validation_status"],
        })
        sql.append(
            "UPDATE public.vademecum_drug_interactions "
            f"SET bibliographic_ref = {vv.sql_str(it['bibliographic_ref'])}, "
            "validation_status = 'validated', "
            f"content_hash = {vv.sql_str(ih)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(iid)};"
        )

    ctx_by_id = {x["id"]: x for x in context_rules}
    for cid in validated_ctx_ids:
        cr = ctx_by_id[cid]
        pred = vv.derive_context_predicate(cr)
        ch = vv.compute_content_hash({
            "sev": cr["severity_tier"], "thresh": cr["threshold_spec"],
            "dose": cr["dose_adjustment_rule"], "act": cr["action_now"],
            "pred": pred, "val": cr["validation_status"],
        })
        if cid == "CTX-WIN-001":
            sql.append(
                "UPDATE public.vademecum_patient_context_rules "
                f"SET threshold_spec = {vv.sql_str(cr['threshold_spec'])}, "
                f"dose_adjustment_rule = {vv.sql_str(cr['dose_adjustment_rule'])}, "
                f"action_now = {vv.sql_str(cr['action_now'])}, "
                f"bibliographic_ref = {vv.sql_str(cr['bibliographic_ref'])}, "
                "validation_status = 'validated', "
                f"content_hash = {vv.sql_str(ch)}, "
                "updated_at = now() "
                f"WHERE id = {vv.sql_str(cid)};"
            )
        else:
            sql.append(
                "UPDATE public.vademecum_patient_context_rules "
                f"SET bibliographic_ref = {vv.sql_str(cr['bibliographic_ref'])}, "
                "validation_status = 'validated', "
                f"content_hash = {vv.sql_str(ch)}, "
                "updated_at = now() "
                f"WHERE id = {vv.sql_str(cid)};"
            )

    adr_by_id = {x["id"]: x for x in adrs}
    for aid in validated_adr_ids:
        adr = adr_by_id[aid]
        ah = vv.compute_content_hash({
            "tier": adr["guardia_alert_tier"], "act": adr["action_now"], "val": adr["validation_status"],
        })
        sql.append(
            "UPDATE public.vademecum_adverse_reactions "
            f"SET bibliographic_ref = {vv.sql_str(adr['bibliographic_ref'])}, "
            "validation_status = 'validated', "
            f"content_hash = {vv.sql_str(ah)}, "
            "updated_at = now() "
            f"WHERE id = {vv.sql_str(aid)};"
        )

    sql.extend([
        "",
        "-- 7) Publish newly qualified monographs meeting the strict adult numeric dose gate.",
        "UPDATE public.vademecum_active_ingredients",
        "SET publication_status = 'approved_published',",
        f"    curated_by = {vv.sql_str(CURATOR)}",
        "WHERE validation_status = 'validated'",
        "  AND monograph_status = 'validated_monograph'",
        f"  AND guardia_adult_dosing ~* {vv.sql_str(DOSE_SQL_PATTERN)};",
        "",
        "-- 8) Recompute child publication strictly from the approved monograph cohort.",
        "WITH RECURSIVE published_family_ids(id, parent_family_id) AS (",
        "    SELECT f.id, f.parent_family_id",
        "    FROM public.vademecum_drug_families f",
        "    WHERE f.id IN (",
        "        SELECT DISTINCT family_id FROM public.vademecum_active_ingredients",
        "        WHERE publication_status = 'approved_published' AND family_id IS NOT NULL",
        "    )",
        "    UNION",
        "    SELECT parent.id, parent.parent_family_id",
        "    FROM public.vademecum_drug_families parent",
        "    JOIN published_family_ids child ON child.parent_family_id = parent.id",
        ")",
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
        "          WITH RECURSIVE family_ids(id, parent_family_id) AS (",
        "              SELECT f.id, f.parent_family_id",
        "              FROM public.vademecum_drug_families f",
        "              WHERE f.id IN (",
        "                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients",
        "                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL",
        "              )",
        "              UNION",
        "              SELECT parent.id, parent.parent_family_id",
        "              FROM public.vademecum_drug_families parent",
        "              JOIN family_ids child ON child.parent_family_id = parent.id",
        "          )",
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
        "          WITH RECURSIVE family_ids(id, parent_family_id) AS (",
        "              SELECT f.id, f.parent_family_id",
        "              FROM public.vademecum_drug_families f",
        "              WHERE f.id IN (",
        "                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients",
        "                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL",
        "              )",
        "              UNION",
        "              SELECT parent.id, parent.parent_family_id",
        "              FROM public.vademecum_drug_families parent",
        "              JOIN family_ids child ON child.parent_family_id = parent.id",
        "          )",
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
        "          WITH RECURSIVE family_ids(id, parent_family_id) AS (",
        "              SELECT f.id, f.parent_family_id",
        "              FROM public.vademecum_drug_families f",
        "              WHERE f.id IN (",
        "                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients",
        "                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL",
        "              )",
        "              UNION",
        "              SELECT parent.id, parent.parent_family_id",
        "              FROM public.vademecum_drug_families parent",
        "              JOIN family_ids child ON child.parent_family_id = parent.id",
        "          )",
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

    closed_ids_sql = ", ".join(vv.sql_str(x["drug_id"]) for x in FASE_A_CLOSED_WITHOUT_DOSING)
    legacy_17_sql = ", ".join(vv.sql_str(x) for x in LEGACY_17_IDS)
    newly_pub_sql = ", ".join(
        vv.sql_str(x)
        for x in [
            "DRG-DIPIRONA",
            "DRG-TEICOPLANINA",
            "DRG-NORFLOXACINA",
            "DRG-CARVEDILOL",
            "DRG-DILTIAZEM",
            "DRG-EPLERENONA",
            "DRG-NITROGLICERINA",
        ]
    )

    sql.extend([
        "",
        "-- 9) Safety net: assert exact post-closure cohort, zero pending review, and strict dose gate.",
        "DO $$",
        "DECLARE",
        "    v_total int;",
        "    v_published int;",
        "    v_pending int;",
        "    v_curated int;",
        "    v_pending_review int;",
        "    v_closed_ok int;",
        "    v_new_pub_ok int;",
        "BEGIN",
        "    SELECT",
        "        count(*),",
        "        count(*) FILTER (WHERE publication_status = 'approved_published'),",
        "        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),",
        f"        count(*) FILTER (WHERE curated_by = {vv.sql_str(CURATOR)}),",
        "        count(*) FILTER (WHERE validation_status = 'extracted_pending_review')",
        "    INTO v_total, v_published, v_pending, v_curated, v_pending_review",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE monograph_status = 'validated_monograph';",
        "",
        "    IF v_total <> 336 OR v_published <> 282 OR v_pending <> 54 OR v_curated <> 282 OR v_pending_review <> 0 THEN",
        "        RAISE EXCEPTION 'fase_a_triage_closure: expected total/published/pending/curated/review=336/282/54/282/0, found %/%/%/%/%',",
        "            v_total, v_published, v_pending, v_curated, v_pending_review;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_new_pub_ok",
        "    FROM public.vademecum_active_ingredients",
        f"    WHERE id IN ({newly_pub_sql})",
        "      AND validation_status = 'validated'",
        "      AND publication_status = 'approved_published'",
        f"      AND curated_by = {vv.sql_str(CURATOR)};",
        "    IF v_new_pub_ok <> 7 THEN",
        "        RAISE EXCEPTION 'fase_a_triage_closure: expected all 7 resolved drugs published, got %', v_new_pub_ok;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_closed_ok",
        "    FROM public.vademecum_active_ingredients",
        f"    WHERE id IN ({closed_ids_sql})",
        "      AND publication_status = 'pending_clinical_approval'",
        "      AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NULL",
        "      AND NULLIF(pg_catalog.btrim(approval_notes), '') IS NOT NULL;",
        "    IF v_closed_ok <> 6 THEN",
        "        RAISE EXCEPTION 'fase_a_triage_closure: expected all 6 closed Fase A huecos pending with notes, got %', v_closed_ok;",
        "    END IF;",
        "",
        "    IF EXISTS (",
        "        SELECT 1 FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR', {legacy_17_sql})",
        "          AND publication_status <> 'pending_clinical_approval'",
        "    ) THEN",
        "        RAISE EXCEPTION 'fase_a_triage_closure: appendix-only and legacy non-numeric rows must remain pending';",
        "    END IF;",
        "",
        "    IF EXISTS (",
        "        SELECT 1 FROM public.vademecum_active_ingredients",
        "        WHERE publication_status = 'approved_published'",
        f"          AND COALESCE(guardia_adult_dosing, '') !~* {vv.sql_str(DOSE_SQL_PATTERN)}",
        "    ) THEN",
        "        RAISE EXCEPTION 'fase_a_triage_closure: every published drug must have numeric adult dose and unit';",
        "    END IF;",
        "",
        "    IF NOT EXISTS (",
        "        SELECT 1 FROM public.vademecum_patient_context_rules",
        "        WHERE id = 'CTX-FASEA-DIP-001'",
        "          AND drug_id = 'DRG-DIPIRONA'",
        "          AND condition_key = 'third_trimester_ge_28w'",
        "          AND rule_metric = 'gestational_weeks'",
        "          AND rule_operator = '>='",
        "          AND rule_min_value = 28.0",
        "          AND publication_status = 'approved_published'",
        "    ) THEN",
        "        RAISE EXCEPTION 'fase_a_triage_closure: CTX-FASEA-DIP-001 must enforce gestational_weeks >= 28.0 and be approved_published';",
        "    END IF;",
        "",
        "    IF EXISTS (SELECT 1 FROM public.vademecum_patient_faq WHERE publication_status <> 'pending_clinical_approval')",
        "       OR EXISTS (SELECT 1 FROM public.vademecum_presentations WHERE publication_status <> 'pending_clinical_approval') THEN",
        "        RAISE EXCEPTION 'fase_a_triage_closure: patient FAQ and presentations must remain pending';",
        "    END IF;",
        "END $$;",
        "",
        "COMMIT;",
        "",
    ])

    MIGRATION_PATH.write_text("\n".join(sql), encoding="utf-8")

    # 8. Write audit artifacts
    published_ids = sorted(
        r["id"] for r in ingredients
        if r["monograph_status"] == "validated_monograph"
        and r["validation_status"] == "validated"
        and vv.has_actual_adult_dose(r.get("guardia_adult_dosing"))
    )
    pending_no_dose_ids = sorted(
        r["id"] for r in ingredients
        if r["id"] not in set(published_ids)
    )
    dosing_source_counts = {
        "Goodman 14e": sum(1 for r in ingredients if r.get("dosing_source") == "Goodman 14e"),
        "FDA label": sum(1 for r in ingredients if r.get("dosing_source") == "FDA label"),
        "DailyMed": sum(1 for r in ingredients if r.get("dosing_source") == "DailyMed"),
        "ANVISA bula": sum(1 for r in ingredients if r.get("dosing_source") == "ANVISA bula"),
        "ANMAT prospecto": sum(1 for r in ingredients if r.get("dosing_source") == "ANMAT prospecto"),
        "EMA SmPC": sum(1 for r in ingredients if r.get("dosing_source") == "EMA SmPC"),
        "NULL": sum(1 for r in ingredients if r.get("dosing_source") is None),
    }

    triage_audit = {
        "phase": "fase_a_triage_and_review_closure",
        "executed_at": datetime.now(timezone.utc).isoformat(),
        "migration": "supabase/migrations/20261212120000_vademecum_fase_a_triage_and_review_closure.sql",
        "counts": {
            "total_active_ingredients": len(ingredients),
            "validated_monographs": sum(1 for r in ingredients if r["validation_status"] == "validated"),
            "extracted_pending_review": sum(1 for r in ingredients if r["validation_status"] == "extracted_pending_review"),
            "with_nonblank_dosing": sum(1 for r in ingredients if (r.get("guardia_adult_dosing") or "").strip()),
            "with_null_dosing": sum(1 for r in ingredients if not (r.get("guardia_adult_dosing") or "").strip()),
            "approved_published": len(published_ids),
            "pending_total": len(pending_no_dose_ids),
            "dosing_source_distribution": dosing_source_counts,
        },
        "added_real_use": ["DRG-DIPIRONA"],
        "fase_a_completed_and_published": [x["drug_id"] for x in FASE_A_DOSING_UPDATES],
        "fase_a_closed_without_dosing": FASE_A_CLOSED_WITHOUT_DOSING,
        "review_resolved_and_published": [x["id"] for x in REVIEW_CLOSURE_INGREDIENTS],
        "validated_child_rows": {
            "interactions": validated_int_ids,
            "context_rules": validated_ctx_ids,
            "adverse_reactions": validated_adr_ids,
        },
    }
    (CHAPTERS_DIR / "FASE-A-TRIAGE-CLOSURE.audit.json").write_text(
        json.dumps(triage_audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    pub_audit_path = CHAPTERS_DIR / "PUBLICACION.audit.json"
    pub_audit = json.loads(pub_audit_path.read_text(encoding="utf-8"))
    pub_audit["migration"] = "supabase/migrations/20261212120000_vademecum_fase_a_triage_and_review_closure.sql"
    pub_audit["counts"] = {
        "total_active_ingredients": len(ingredients),
        "approved_published": len(published_ids),
        "pending_without_adult_dosing": len(pending_no_dose_ids),
        "pending_extracted_pending_review": 0,
        "pending_total": len(pending_no_dose_ids),
    }
    pub_audit["published_drug_ids"] = published_ids
    pub_audit["pending_without_adult_dosing_drug_ids"] = pending_no_dose_ids
    pub_audit["pending_extracted_review_drugs"] = []
    pub_audit_path.write_text(json.dumps(pub_audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(json.dumps(triage_audit["counts"], indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
