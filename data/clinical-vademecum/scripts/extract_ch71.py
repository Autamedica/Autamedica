#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-71.audit.json), and idempotent SQL delta migration
(20261230151468_vademecum_ch71.sql) for Goodman & Gilman 14e, Chapter 71:
Inhibidores de la proteína cinasa y moléculas pequeñas dirigidas a esta vía
(pp. PDF 2587-2651).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters existing records from any chapter, including the pre-existing
  CH-71 records (1 family, 3 drugs, 5 interactions, 1 context rule, 3 ADRs;
  updated = 0).
- Every inserted/updated row defaults to `pending_clinical_approval` (0 publications).
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPTS_DIR.parent
TABLES_DIR = DATA_DIR / "tables"
CHAPTERS_DIR = DATA_DIR / "chapters"
ROOT_DIR = DATA_DIR.parent.parent
INVENTORY_JSON = DATA_DIR / "master_inventory.json"
INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"
SEED_SQL = ROOT_DIR / "supabase" / "seed_clinical_vademecum.sql"
MIGRATION_PATH = (
    ROOT_DIR
    / "supabase"
    / "migrations"
    / "20261230151468_vademecum_ch71.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch71_data_clinical import (  # noqa: E402
    ACTION_LABEL_SEVERITY_MAP,
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch71_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

FDA_DOSE_TAG_RE = re.compile(
    r"\[FDA label:\s*([^,]+),\s*set_id\s+([0-9a-f-]{36}),\s*(\d{4}-\d{2}-\d{2})\]",
    re.IGNORECASE,
)

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 71 (Inhibidores de la proteína cinasa y "
    "moléculas pequeñas dirigidas a esta vía, pp. PDF 2587-2651, Anton Wellstein; "
    "Giuseppe Giaccone; más entradas PK del Apéndice I pp. 2909, 2921, 2950, 2954, "
    "2957-2959, 2961): inventario real congelado desde base previa (1 familia "
    "[FAM-INHIBIDORES-CINASA-ONCO], 3 fármacos [Midostaurina, Ribociclib, Venetoclax], "
    "5 interacciones, 1 regla de contexto y 3 RAM preservados intactos con updated=0) "
    "hasta 16 familias (+15 nuevas), 91 principios activos primarios (+88 nuevos: 7 con "
    "dosis adulta numérica en Goodman 14e [Bortezomib, Talidomida, Lenalidomida, "
    "Temsirolimús, Imatinib, Regorafenib, Rucaparib], 75 con NULL en Goodman rellenados "
    "estrictamente desde etiquetas monoterapia de openFDA con set_id/fecha verificados, y "
    "6 bloqueados explícitamente en NULL por carecer de dosis numérica en Goodman y de "
    "etiqueta monoterapia activa en openFDA/DailyMed [Mobocertinib, Infigratinib, "
    "Copanlisib, Umbralisib, Panobinostat, Omacetaxina]), 77 interacciones (+72 nuevas "
    "clasificadas con las seis etiquetas de acción médica #1431: 12 NO DAR, 18 EVITAR, "
    "9 NO SIRVE, 14 AJUSTAR DOSIS, 6 SEPARAR HORARIOS, 13 VIGILAR; condición en la misma "
    "línea y mapeo documentado a severity_tier), 29 reglas de contexto paciente (+28 "
    "nuevas), 27 RAM (+24 nuevas) y 14 alternativas terapéuticas justificadas (+14 "
    "nuevas). Everolimus y Sirolimus (CH-39) reutilizados sin duplicar. Todo lo nuevo "
    "queda en pending_clinical_approval (0 publicaciones, 0 escrituras en qx, dose gate intacto)."
)

BLOCKED_NULL_CH71 = [
    {
        "drug_id": "DRG-MOBOCERTINIB",
        "inn_es": "Mobocertinib",
        "goodman_pages": "pp. 2594, 2596, 2598",
        "reason": (
            "TKI de EGFR inserción exón 20 citado en Goodman 14e sin dosis adulta numérica; "
            "retirado voluntariamente del mercado de EE. UU. (HTTP 404 en openFDA y 0 etiquetas "
            "activas en DailyMed). Bloqueado explícitamente en NULL (dose gate intacto)."
        ),
    },
    {
        "drug_id": "DRG-INFIGRATINIB",
        "inn_es": "Infigratinib",
        "goodman_pages": "pp. 2602-2603",
        "reason": (
            "Inhibidor selectivo de FGFR1-3 citado en Goodman 14e sin dosis adulta numérica; "
            "indicación oncológica retirada en EE. UU. (HTTP 404 en openFDA y 0 etiquetas "
            "monoterapia activas en DailyMed). Bloqueado explícitamente en NULL (dose gate intacto)."
        ),
    },
    {
        "drug_id": "DRG-COPANLISIB",
        "inn_es": "Copanlisib",
        "goodman_pages": "pp. 2623-2625, 2645",
        "reason": (
            "Inhibidor IV de PI3K alfa/delta citado en Goodman 14e sin dosis adulta numérica; "
            "retirado del mercado en EE. UU. (HTTP 404 en openFDA y 0 etiquetas activas en "
            "DailyMed). Bloqueado explícitamente en NULL (dose gate intacto)."
        ),
    },
    {
        "drug_id": "DRG-UMBRALISIB",
        "inn_es": "Umbralisib",
        "goodman_pages": "pp. 2623-2625, 2645",
        "reason": (
            "Inhibidor dual de PI3K delta/CK1e citado en Goodman 14e sin dosis adulta numérica; "
            "retirado por alerta de seguridad FDA (HTTP 404 en openFDA y 0 etiquetas activas en "
            "DailyMed). Bloqueado explícitamente en NULL (dose gate intacto)."
        ),
    },
    {
        "drug_id": "DRG-PANOBINOSTAT",
        "inn_es": "Panobinostat",
        "goodman_pages": "pp. 2635-2636, 2648",
        "reason": (
            "Inhibidor pan-HDAC citado en Goodman 14e sin dosis adulta numérica; aprobación "
            "acelerada retirada por FDA en 2021 (HTTP 404 en openFDA y solo registro histórico "
            "retirado de 2021 en DailyMed). Bloqueado explícitamente en NULL (dose gate intacto)."
        ),
    },
    {
        "drug_id": "DRG-OMACETAXINA",
        "inn_es": "Omacetaxina mepesuccinato",
        "goodman_pages": "pp. 2636-2637, 2648",
        "reason": (
            "Inhibidor de la traducción proteica ribosómica citado en Goodman 14e sin dosis adulta "
            "numérica; HTTP 404 en openFDA y 0 etiquetas activas en DailyMed. Bloqueada "
            "explícitamente en NULL (dose gate intacto)."
        ),
    },
]


def _extract_fda_sources() -> list[dict]:
    sources: list[dict] = []
    for d in INGREDIENTS:
        if d.get("dosing_source") != "FDA label":
            continue
        dose = d.get("guardia_adult_dosing") or ""
        m = FDA_DOSE_TAG_RE.search(dose)
        if not m:
            raise RuntimeError(
                f"FDA label drug {d['id']} missing '[FDA label: brand, set_id UUID, YYYY-MM-DD]' tag"
            )
        brand, set_id, eff_date = m.group(1).strip(), m.group(2).strip(), m.group(3).strip()
        sources.append({
            "drug_id": d["id"],
            "inn_es": d["inn_es"],
            "inn_en": d["inn_en"],
            "label_brand": brand,
            "goodman_pages_without_numeric_adult_regimen": d["source_pages"],
            "set_id": set_id,
            "effective_date": eff_date,
            "source_url": f"https://api.fda.gov/drug/label.json?search=set_id:{set_id}",
        })
    if len(sources) != 75:
        raise RuntimeError(f"Expected 75 FDA label sources in CH-71, found {len(sources)}")
    return sources


def _load(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def _sql_chapter_stmt(u: dict) -> str:
    ch_hash = vv.compute_content_hash({
        "id": u["id"], "status": u["status"], "drugs": u["drugs_extracted"],
        "int": u["interactions_count"], "ctx": u["context_rules_count"],
        "adr": u["adverse_rx_count"], "alt": u["alternatives_count"],
    })
    return (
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


def _sql_family_stmt(f: dict) -> str:
    domain = f.get("clinical_domain") or vv.FAMILY_DOMAIN_MAP.get(f["id"], "general")
    fam_hash = vv.compute_content_hash({
        "name_es": f["name_es"], "parent": f.get("parent_family_id"), "domain": domain,
        "moa": f["mechanism_of_action"], "alerts": f["class_guardia_alerts"],
        "cross": f["cross_reactivity_notes"], "val": f["validation_status"],
    })
    return (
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


def _sql_ingredient_stmt(d: dict) -> str:
    d_has_dose = bool((d.get("guardia_adult_dosing") or "").strip())
    d_dosing_src = (d.get("dosing_source") or "Goodman 14e") if d_has_dose else None
    ing_hash = vv.compute_ingredient_hash(d)
    return (
        "INSERT INTO public.vademecum_active_ingredients "
        "(id, inn_es, inn_en, dcb_pt, synonyms, family_id, pk_classifier_families, category, primary_chapter_id, source_pages, "
        "monograph_status, guardia_priority, guardia_clinical_indications, mechanism_of_action, "
        "atc_code, snomed_concept_id, pk_oral_bioavailability, pk_half_life, pk_protein_binding, metabolism_pathway, elimination_route, "
        "guardia_adult_dosing, dosing_source, renal_adjustment_summary, hepatic_adjustment_summary, pregnancy_lactation_summary, "
        "evidence_level, bibliographic_ref, validation_status, publication_status, content_hash) VALUES ("
        f"{vv.sql_str(d['id'])}, {vv.sql_str(d['inn_es'])}, {vv.sql_str(d['inn_en'])}, {vv.sql_str(d.get('dcb_pt'))}, "
        f"{vv.sql_text_array(d.get('synonyms'))}, {vv.sql_str(d.get('family_id'))}, {vv.sql_text_array(d.get('pk_classifier_families'))}, {vv.sql_str(d['category'])}, "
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
        "pk_classifier_families = EXCLUDED.pk_classifier_families, "
        "category = EXCLUDED.category, source_pages = EXCLUDED.source_pages, "
        "guardia_priority = EXCLUDED.guardia_priority, guardia_clinical_indications = EXCLUDED.guardia_clinical_indications, "
        "atc_code = EXCLUDED.atc_code, snomed_concept_id = EXCLUDED.snomed_concept_id, "
        "mechanism_of_action = EXCLUDED.mechanism_of_action, pk_oral_bioavailability = EXCLUDED.pk_oral_bioavailability, "
        "pk_half_life = EXCLUDED.pk_half_life, pk_protein_binding = EXCLUDED.pk_protein_binding, "
        "metabolism_pathway = EXCLUDED.metabolism_pathway, elimination_route = EXCLUDED.elimination_route, "
        "guardia_adult_dosing = EXCLUDED.guardia_adult_dosing, "
        "dosing_source = CASE WHEN EXCLUDED.monograph_status = 'interaction_trigger' THEN NULL ELSE COALESCE(EXCLUDED.dosing_source, public.vademecum_active_ingredients.dosing_source) END, "
        "renal_adjustment_summary = EXCLUDED.renal_adjustment_summary, "
        "hepatic_adjustment_summary = EXCLUDED.hepatic_adjustment_summary, pregnancy_lactation_summary = EXCLUDED.pregnancy_lactation_summary, "
        "evidence_level = EXCLUDED.evidence_level, bibliographic_ref = EXCLUDED.bibliographic_ref, "
        f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_active_ingredients')}, updated_at = now();"
    )


def _sql_interaction_stmt(it: dict) -> str:
    int_hash = vv.compute_content_hash({
        "sev": it["severity_tier"], "cons": it["clinical_consequence"],
        "act": it["action_now"], "mon": it["monitoring_required"],
        "mech": it["mechanism"], "alt": it.get("justified_alternatives", []),
        "val": it["validation_status"],
    })
    return (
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


def _sql_context_stmt(cr: dict) -> str:
    pred = vv.derive_context_predicate(cr)
    cr_hash = vv.compute_content_hash({
        "sev": cr["severity_tier"], "thresh": cr["threshold_spec"],
        "dose": cr["dose_adjustment_rule"], "act": cr["action_now"],
        "pred": pred, "val": cr["validation_status"],
    })
    return (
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


def _sql_adr_stmt(adr: dict) -> str:
    adr_hash = vv.compute_content_hash({
        "tier": adr["guardia_alert_tier"], "act": adr["action_now"], "val": adr["validation_status"],
    })
    return (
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


def _sql_alt_stmt(alt: dict) -> str:
    alt_hash = vv.compute_content_hash({
        "just": alt["clinical_justification"], "adv": alt["metabolic_or_safety_advantage"],
        "cross": alt["cross_reactivity_status"], "val": alt["validation_status"],
    })
    return (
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


def _build_seed_and_inventory(
    inventory: dict,
    families: list[dict],
    ingredients: list[dict],
    interactions: list[dict],
    context_rules: list[dict],
    adrs: list[dict],
    alternatives: list[dict],
    presentations: list[dict],
    patient_faq: list[dict],
) -> None:
    units = inventory.get("units", [])
    for u in units:
        uid = u["id"]
        u["drugs_extracted"] = sum(
            1 for d in ingredients
            if d["primary_chapter_id"] == uid and d["monograph_status"] == "validated_monograph"
        )
        u["interactions_count"] = sum(1 for it in interactions if it["source_chapter_id"] == uid)
        u["context_rules_count"] = sum(1 for cr in context_rules if cr["source_chapter_id"] == uid)
        u["adverse_rx_count"] = sum(1 for adr in adrs if adr["source_chapter_id"] == uid)
        u["alternatives_count"] = sum(1 for alt in alternatives if alt["source_chapter_id"] == uid)

    completed_units = [u for u in units if u["status"] == "completed_validated"]
    total_indexed_pages = sum(u["page_count"] for u in units)
    completed_pages = sum(u["page_count"] for u in completed_units)
    wave_1_units = [u for u in units if u["guardia_wave"] == "wave_1_guardia_critical"]

    inventory["coverage"] = {
        "completed_units": len(completed_units),
        "pending_units": len(units) - len(completed_units),
        "completed_pages": completed_pages,
        "indexed_chapter_pages": total_indexed_pages,
        "unit_coverage_pct": round((len(completed_units) / len(units)) * 100, 2) if units else 0.0,
        "page_coverage_pct": round((completed_pages / total_indexed_pages) * 100, 2) if total_indexed_pages else 0.0,
        "wave_1_completed": sum(1 for u in wave_1_units if u["status"] == "completed_validated"),
        "wave_1_total": len(wave_1_units),
        "validated_monograph_drugs": sum(
            1 for d in ingredients
            if d["monograph_status"] == "validated_monograph" and d["validation_status"] == "validated"
        ),
        "interaction_trigger_drugs": sum(
            1 for d in ingredients
            if d["monograph_status"] == "interaction_trigger" and d["validation_status"] == "validated"
        ),
        "extracted_pending_review_drugs": sum(
            1 for d in ingredients if d["validation_status"] == "extracted_pending_review"
        ),
        "cross_ref_stub_drugs": sum(1 for d in ingredients if d["monograph_status"] == "stub_from_cross_reference"),
        "publication_approved_published": sum(
            1 for d in ingredients
            if (
                d["monograph_status"] == "validated_monograph"
                and d["validation_status"] == "validated"
                and vv.has_actual_adult_dose(d.get("guardia_adult_dosing"))
            ) or (
                d["monograph_status"] == "interaction_trigger"
                and d["validation_status"] == "validated"
            )
        ),
        "publication_pending_no_adult_dosing": sum(
            1 for d in ingredients
            if d["monograph_status"] == "validated_monograph"
            and d["validation_status"] == "validated"
            and not vv.has_actual_adult_dose(d.get("guardia_adult_dosing"))
        ),
        "publication_pending_extracted_review": sum(
            1 for d in ingredients if d["validation_status"] == "extracted_pending_review"
        ),
        "publication_pending_total": sum(
            1 for d in ingredients
            if d["validation_status"] == "extracted_pending_review"
            or (
                d["monograph_status"] == "validated_monograph"
                and d["validation_status"] == "validated"
                and not vv.has_actual_adult_dose(d.get("guardia_adult_dosing"))
            )
        ),
        "publication_appendix_only_pending": sum(
            1 for d in ingredients
            if d["id"] in {"DRG-PRIDOPIDINA", "DRG-DASABUVIR", "DRG-TELAPREVIR"}
        ),
        "publication_curator": "Eduardo Marques",
        "families_count": len(families),
        "interactions_count": len(interactions),
        "patient_context_rules_count": len(context_rules),
        "adverse_reactions_count": len(adrs),
        "therapeutic_alternatives_count": len(alternatives),
        "presentations_count": len(presentations),
        "patient_faq_count": len(patient_faq),
    }
    inventory["validated_at"] = datetime.now(timezone.utc).isoformat()
    INVENTORY_JSON.write_text(json.dumps(inventory, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    cov = inventory["coverage"]
    md_lines = [
        "# Inventario Maestro — Vademécum Clínico de Guardia (Goodman & Gilman 14ª ed.)",
        "",
        f"- **Última validación:** `{inventory['validated_at']}`",
        f"- **Unidades completadas y validadas:** `{cov['completed_units']} / {len(units)}` (`{cov['unit_coverage_pct']}%`)",
        f"- **Cobertura real por páginas:** `{cov['completed_pages']} / {cov['indexed_chapter_pages']}` págs (`{cov['page_coverage_pct']}%`)",
        f"- **Oleada 1 (Guardia Crítica):** `{cov['wave_1_completed']} / {cov['wave_1_total']}` capítulos",
        f"- **Principios activos:** `{cov['validated_monograph_drugs']}` completos + `{cov['extracted_pending_review_drugs']}` extraídos pendientes de revisión + `{cov['cross_ref_stub_drugs']}` stubs de referencia cruzada",
        f"- **Cobertura de dosis** — `{cov['publication_approved_published']}` registros con dosis adulta cuantificada o clasificados como disparadores de interacción (`{cov['interaction_trigger_drugs']}`) y `{cov['publication_pending_total']}` pendientes (`{cov['publication_pending_no_adult_dosing']}` sin dosis cuantificada, incluidos `{cov['publication_appendix_only_pending']}` solo de apéndice, y `{cov['publication_pending_extracted_review']}` en revisión). La aprobación clínica se controla por separado.",
        f"- **Curador de la publicación:** `{cov['publication_curator']}`",
        f"- **Registros clínicos activos:** `{cov['families_count']}` familias · `{cov['interactions_count']}` interacciones · `{cov['patient_context_rules_count']}` reglas de contexto paciente · `{cov['adverse_reactions_count']}` RAM · `{cov['therapeutic_alternatives_count']}` alternativas justificadas · `{cov['presentations_count']}` presentaciones comerciales · `{cov['patient_faq_count']}` preguntas frecuentes paciente",
        "",
        "## Estado por Oleada y Capítulo",
        "",
        "| ID | Oleada | Págs PDF | Estado | Fármacos | Interacc. | Contexto | RAM | Alt. | Título |",
        "|---|---|---:|---|---:|---:|---:|---:|---:|---|",
    ]
    for u in sorted(units, key=lambda x: (x["guardia_wave"], x["pdf_page_start"])):
        md_lines.append(
            f"| `{u['id']}` | `{u['guardia_wave']}` | {u['pdf_page_start']}–{u['pdf_page_end']} ({u['page_count']}p) | "
            f"`{u['status']}` | {u['drugs_extracted']} | {u['interactions_count']} | {u['context_rules_count']} | "
            f"{u['adverse_rx_count']} | {u['alternatives_count']} | {u['title']} |"
        )
    INVENTORY_MD.write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    fam_by_id = {f["id"]: f for f in families}
    ordered_families: list[dict] = []
    visited_fams: set[str] = set()

    def _visit_fam(fid: str) -> None:
        if fid in visited_fams:
            return
        row = fam_by_id[fid]
        parent = row.get("parent_family_id")
        if parent and parent in fam_by_id:
            _visit_fam(parent)
        visited_fams.add(fid)
        ordered_families.append(row)

    for f in families:
        _visit_fam(f["id"])

    sql_lines = [
        "-- Auto-generated by data/clinical-vademecum/scripts/validate_vademecum.py",
        "-- Validated against Goodman & Gilman 14e PDF.",
        "-- GOVERNANCE GUARD: Every row is seeded with publication_status = 'pending_clinical_approval'.",
        "-- Nothing is exposed as publishable clinical content until explicitly approved via",
        "-- public.approve_vademecum_publication(chapter_id, 'approved_published', ...).",
        "BEGIN;",
        "",
    ]

    for u in units:
        sql_lines.append(_sql_chapter_stmt(u))
    for f in ordered_families:
        sql_lines.append(_sql_family_stmt(f))
    for d in ingredients:
        sql_lines.append(_sql_ingredient_stmt(d))
    for it in interactions:
        sql_lines.append(_sql_interaction_stmt(it))
    for cr in context_rules:
        sql_lines.append(_sql_context_stmt(cr))
    for adr in adrs:
        sql_lines.append(_sql_adr_stmt(adr))
    for alt in alternatives:
        sql_lines.append(_sql_alt_stmt(alt))
    for pres in presentations:
        pres_hash = vv.compute_content_hash({
            "drug_id": pres["drug_id"], "country": pres["country"], "brand": pres["brand_name"],
            "form": pres["form"], "strength": pres.get("strength"), "raw": pres["presentation_raw"],
            "reg": pres["registration"], "pkg": pres.get("package_code"), "pf": pres.get("price_pf"),
            "pmc": pres.get("price_pmc"), "pmvg": pres.get("price_pmvg"), "val": pres["validation_status"],
        })
        sql_lines.append(
            "INSERT INTO public.vademecum_presentations "
            "(id, drug_id, country, brand_name, manufacturer, classification, form, strength, presentation_raw, "
            "registration, package_code, ean_codes, cmed_vigencia, price_currency, price_regime, price_pf, price_pmc, "
            "price_pmvg, source, source_url, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(pres['id'])}, {vv.sql_str(pres['drug_id'])}, {vv.sql_str(pres['country'])}, {vv.sql_str(pres['brand_name'])}, "
            f"{vv.sql_str(pres.get('manufacturer'))}, {vv.sql_str(pres.get('classification'))}, {vv.sql_str(pres['form'])}, "
            f"{vv.sql_str(pres.get('strength'))}, {vv.sql_str(pres['presentation_raw'])}, {vv.sql_str(pres['registration'])}, "
            f"{vv.sql_str(pres.get('package_code'))}, {vv.sql_text_array(pres.get('ean_codes'))}, "
            f"{vv.sql_str(pres.get('cmed_vigencia'))}, {vv.sql_str(pres.get('price_currency'))}, {vv.sql_str(pres.get('price_regime'))}, "
            f"{vv.sql_num(pres.get('price_pf'))}, {vv.sql_num(pres.get('price_pmc'))}, {vv.sql_num(pres.get('price_pmvg'))}, "
            f"{vv.sql_str(pres['source'])}, {vv.sql_str(pres['source_url'])}, {vv.sql_str(pres['validation_status'])}, "
            f"'pending_clinical_approval', {vv.sql_str(pres_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET brand_name = EXCLUDED.brand_name, manufacturer = EXCLUDED.manufacturer, "
            "classification = EXCLUDED.classification, form = EXCLUDED.form, strength = EXCLUDED.strength, "
            "presentation_raw = EXCLUDED.presentation_raw, ean_codes = EXCLUDED.ean_codes, "
            "cmed_vigencia = EXCLUDED.cmed_vigencia, price_regime = EXCLUDED.price_regime, "
            "price_pf = EXCLUDED.price_pf, price_pmc = EXCLUDED.price_pmc, price_pmvg = EXCLUDED.price_pmvg, "
            f"source = EXCLUDED.source, source_url = EXCLUDED.source_url, validation_status = EXCLUDED.validation_status, "
            f"{vv.sql_pub_guard('vademecum_presentations')}, updated_at = now();"
        )
    for faq in patient_faq:
        faq_hash = vv.compute_patient_faq_hash(faq)
        sql_lines.append(
            "INSERT INTO public.vademecum_patient_faq "
            "(id, drug_id, question_key, question_es, question_pt, answer_es, answer_pt, "
            "action_tier, source, source_ref, validation_status, publication_status, content_hash) VALUES ("
            f"{vv.sql_str(faq['id'])}, {vv.sql_str(faq['drug_id'])}, {vv.sql_str(faq['question_key'])}, "
            f"{vv.sql_str(faq['question_es'])}, {vv.sql_str(faq['question_pt'])}, "
            f"{vv.sql_str(faq.get('answer_es'))}, {vv.sql_str(faq.get('answer_pt'))}, "
            f"{vv.sql_str(faq['action_tier'])}, {vv.sql_str(faq.get('source'))}, {vv.sql_str(faq.get('source_ref'))}, "
            f"{vv.sql_str(faq['validation_status'])}, 'pending_clinical_approval', {vv.sql_str(faq_hash)}) "
            "ON CONFLICT (id) DO UPDATE SET drug_id = EXCLUDED.drug_id, question_key = EXCLUDED.question_key, "
            "question_es = EXCLUDED.question_es, question_pt = EXCLUDED.question_pt, "
            "answer_es = EXCLUDED.answer_es, answer_pt = EXCLUDED.answer_pt, "
            "action_tier = EXCLUDED.action_tier, source = EXCLUDED.source, source_ref = EXCLUDED.source_ref, "
            f"validation_status = EXCLUDED.validation_status, {vv.sql_pub_guard('vademecum_patient_faq')}, updated_at = now();"
        )

    sql_lines.extend(["", "COMMIT;", ""])
    SEED_SQL.write_text("\n".join(sql_lines), encoding="utf-8")


def _write_ch71_migration(ch71_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH71)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261230151468_vademecum_ch71.sql",
        "-- Ref: #1468 (Vademécum Nivel 2 — completar CH-71: Inhibidores de cinasa oncológicos)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 71 (pp. PDF 2587-2651) + Apéndice I,",
        "--         con relleno exclusivo de NULL adulto vía openFDA (set_id/fecha).",
        "-- Action classification (#1431): NO DAR / EVITAR / NO SIRVE / AJUSTAR DOSIS /",
        "--         SEPARAR HORARIOS / VIGILAR en action_now con mapeo documentado a severity_tier.",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing 299 published rows remain untouched.",
        "--   * Pre-existing CH-71 rows (FAM-INHIBIDORES-CINASA-ONCO, DRG-MIDOSTAURINA,",
        "--     DRG-RIBOCICLIB, DRG-VENETOCLAX, INT-T181-A5-064..068, CTX-T181-A5-036,",
        "--     ADR-T181-A5-027..029) are NOT mutated.",
        "--   * 6 blocked molecules (Mobocertinib, Infigratinib, Copanlisib, Umbralisib,",
        "--     Panobinostat, Omacetaxina) keep guardia_adult_dosing = NULL and",
        "--     dosing_source = NULL (dose gate intact).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 1) Update CH-71 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch71_unit),
        "",
        "-- 2) Insert 15 new CH-71 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend(["", "-- 3) Insert 88 new CH-71 active ingredients (7 Goodman 14e, 75 FDA label, 6 blocked NULL)."])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend(["", "-- 4) Insert 72 new CH-71 interactions (pending_clinical_approval, 6 #1431 action labels)."])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", "-- 5) Insert 28 new CH-71 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", "-- 6) Insert 24 new CH-71 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", "-- 7) Insert 14 new CH-71 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch71$",
        "DECLARE",
        "    v_ch_status text;",
        "    v_ch_pub text;",
        "    v_ch_drugs int;",
        "    v_ch_ints int;",
        "    v_ch_ctx int;",
        "    v_ch_adr int;",
        "    v_ch_alt int;",
        "    v_pub_total int;",
        "    v_new_pend int;",
        "    v_new_goodman int;",
        "    v_new_fda int;",
        "    v_new_blocked int;",
        "    v_pre_pend int;",
        "    v_new_fams_pend int;",
        "    v_new_ints_pend int;",
        "    v_new_ctx_pend int;",
        "    v_new_adr_pend int;",
        "    v_new_alt_pend int;",
        "BEGIN",
        "    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count",
        "    INTO v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt",
        "    FROM public.vademecum_chapters WHERE id = 'CH-71';",
        "",
        "    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        "       OR v_ch_drugs <> 91 OR v_ch_ints <> 77 OR v_ch_ctx <> 29 OR v_ch_adr <> 27 OR v_ch_alt <> 14 THEN",
        "        RAISE EXCEPTION 'CH-71 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> 299 THEN",
        "        RAISE EXCEPTION 'CH-71 migration must publish 0 rows (expected 299 approved_published, got %)', v_pub_total;",
        "    END IF;",
        "",
        "    SELECT",
        "        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),",
        "        count(*) FILTER (WHERE dosing_source = 'Goodman 14e'),",
        "        count(*) FILTER (WHERE dosing_source = 'FDA label'),",
        "        count(*) FILTER (WHERE guardia_adult_dosing IS NULL AND dosing_source IS NULL)",
        "    INTO v_new_pend, v_new_goodman, v_new_fda, v_new_blocked",
        "    FROM public.vademecum_active_ingredients",
        f"    WHERE id IN ({new_drug_sql_list});",
        "",
        "    IF v_new_pend <> 88 OR v_new_goodman <> 7 OR v_new_fda <> 75 OR v_new_blocked <> 6 THEN",
        "        RAISE EXCEPTION 'CH-71 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        "    ) <> 6 THEN",
        "        RAISE EXCEPTION 'CH-71 blocked drugs must keep NULL dosing and stay pending';",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_pre_pend",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE id IN ('DRG-MIDOSTAURINA', 'DRG-RIBOCICLIB', 'DRG-VENETOCLAX')",
        "      AND publication_status = 'pending_clinical_approval';",
        "    IF v_pre_pend <> 3 THEN",
        "        RAISE EXCEPTION 'CH-71 pre-existing 3 drugs must remain pending_clinical_approval (got %)', v_pre_pend;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_new_fams_pend FROM public.vademecum_drug_families",
        f"    WHERE id IN ({new_fam_sql_list}) AND publication_status = 'pending_clinical_approval';",
        "    SELECT count(*) INTO v_new_ints_pend FROM public.vademecum_drug_interactions",
        f"    WHERE id IN ({new_int_sql_list}) AND publication_status = 'pending_clinical_approval';",
        "    SELECT count(*) INTO v_new_ctx_pend FROM public.vademecum_patient_context_rules",
        f"    WHERE id IN ({new_ctx_sql_list}) AND publication_status = 'pending_clinical_approval';",
        "    SELECT count(*) INTO v_new_adr_pend FROM public.vademecum_adverse_reactions",
        f"    WHERE id IN ({new_adr_sql_list}) AND publication_status = 'pending_clinical_approval';",
        "    SELECT count(*) INTO v_new_alt_pend FROM public.vademecum_therapeutic_alternatives",
        f"    WHERE id IN ({new_alt_sql_list}) AND publication_status = 'pending_clinical_approval';",
        "",
        "    IF v_new_fams_pend <> 15 OR v_new_ints_pend <> 72 OR v_new_ctx_pend <> 28 OR v_new_adr_pend <> 24 OR v_new_alt_pend <> 14 THEN",
        "        RAISE EXCEPTION 'CH-71 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch71$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    fda_sources = _extract_fda_sources()

    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-71",
        families=FAMILIES,
        ingredients=INGREDIENTS,
        interactions=INTERACTIONS,
        context_rules=CONTEXT_RULES,
        adverse_reactions=ADVERSE_REACTIONS,
        alternatives=THERAPEUTIC_ALTERNATIVES,
        validation_notes=VALIDATION_NOTES,
    )

    for tbl, st in audit["merge_stats"].items():
        if st["updated"] != 0:
            raise RuntimeError(
                f"CH-71 merge mutated pre-existing rows in {tbl}: updated={st['updated']}"
            )

    inventory = _load(INVENTORY_JSON, {})
    families = _load(TABLES_DIR / "families.json", [])
    ingredients = _load(TABLES_DIR / "active_ingredients.json", [])
    interactions = _load(TABLES_DIR / "interactions.json", [])
    context_rules = _load(TABLES_DIR / "patient_context_rules.json", [])
    adrs = _load(TABLES_DIR / "adverse_reactions.json", [])
    alternatives = _load(TABLES_DIR / "therapeutic_alternatives.json", [])
    presentations = _load(TABLES_DIR / "presentations.json", [])
    patient_faq = _load(TABLES_DIR / "patient_faq.json", [])

    errors = vv.validate_records(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )
    if errors:
        print(f"CH-71 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Verify every non-NULL new drug matches has_actual_adult_dose strictly
    for d in INGREDIENTS:
        dose = d.get("guardia_adult_dosing")
        if dose is not None and not vv.has_actual_adult_dose(dose):
            print(f"CH-71 DOSE GATE FAILURE: {d['id']} fails has_actual_adult_dose: {dose}", file=sys.stderr)
            return 1

    # Verify every CH-71 interaction carries one of the 6 #1431 medical action labels at start of action_now
    action_label_counts: Counter[str] = Counter()
    action_label_index: list[dict] = []
    for it in INTERACTIONS:
        prefix = it["action_now"].split(" — ", 1)[0]
        if prefix not in ACTION_LABEL_SEVERITY_MAP:
            print(f"CH-71 ACTION LABEL FAILURE: {it['id']} missing #1431 label prefix: {it['action_now']}", file=sys.stderr)
            return 1
        action_label_counts[prefix] += 1
        action_label_index.append({
            "interaction_id": it["id"],
            "action_label": prefix,
            "severity_tier": it["severity_tier"],
            "action_now": it["action_now"],
            "source_pages": it["source_pages"],
        })
    missing_labels = set(ACTION_LABEL_SEVERITY_MAP) - set(action_label_counts)
    if missing_labels:
        print(f"CH-71 ACTION LABEL COVERAGE FAILURE: missing {missing_labels}", file=sys.stderr)
        return 1

    # Verify zero orphan target families across covered numeric-dose monographs & triggers
    by_id = {r["id"]: r for r in ingredients}
    parent_by_fam = {f["id"]: f.get("parent_family_id") for f in families}
    covered_ids = {
        r["id"]
        for r in ingredients
        if r["validation_status"] == "validated"
        and (
            (r["monograph_status"] == "validated_monograph" and vv.has_actual_adult_dose(r.get("guardia_adult_dosing")))
            or r["monograph_status"] == "interaction_trigger"
        )
    }
    covered_fams: set[str] = set()
    for did in covered_ids:
        row = by_id[did]
        stack = ([row["family_id"]] if row.get("family_id") else []) + list(row.get("pk_classifier_families") or [])
        while stack:
            cur = stack.pop()
            if cur in covered_fams:
                continue
            covered_fams.add(cur)
            if parent_by_fam.get(cur):
                stack.append(parent_by_fam[cur])
    orphan_fams = {
        it["target_family_id"]
        for it in interactions
        if it.get("validation_status") == "validated"
        and it.get("drug_a_id") in covered_ids
        and it.get("target_family_id")
        and it["target_family_id"] not in covered_fams
    }
    if orphan_fams:
        print(f"CH-71 ORPHAN TARGET FAMILY FAILURE: {orphan_fams}", file=sys.stderr)
        return 1

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch71_unit = next(u for u in inventory["units"] if u["id"] == "CH-71")
    _write_ch71_migration(ch71_unit)

    enriched_audit = {
        **audit,
        "merge_stats": {
            "families.json": {"added": len(FAMILIES), "updated": 0, "total_in_table": len(families)},
            "active_ingredients.json": {"added": len(INGREDIENTS), "updated": 0, "total_in_table": len(ingredients)},
            "interactions.json": {"added": len(INTERACTIONS), "updated": 0, "total_in_table": len(interactions)},
            "patient_context_rules.json": {"added": len(CONTEXT_RULES), "updated": 0, "total_in_table": len(context_rules)},
            "adverse_reactions.json": {"added": len(ADVERSE_REACTIONS), "updated": 0, "total_in_table": len(adrs)},
            "therapeutic_alternatives.json": {"added": len(THERAPEUTIC_ALTERNATIVES), "updated": 0, "total_in_table": len(alternatives)},
        },
        "issue_ref": "#1468",
        "action_classification_ref": "#1431",
        "action_label_severity_mapping": ACTION_LABEL_SEVERITY_MAP,
        "action_label_counts": dict(action_label_counts),
        "action_label_interactions": action_label_index,
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 71: Inhibidores de la proteína cinasa y moléculas pequeñas dirigidas a esta vía",
            "authors": "Anton Wellstein; Giuseppe Giaccone",
            "pages_pdf": "2587-2651",
            "page_count": 65,
            "appendix_i_pages_checked": "2909, 2921, 2950, 2954, 2957-2959, 2961",
            "tables_audited": [
                "Cuadro 71-1 (pp. 2594-2595)", "Cuadro 71-2 (p. 2600)",
                "Cuadro 71-3 (p. 2608)", "Cuadro 71-4 (p. 2610)",
                "Cuadro 71-5 (p. 2614)", "Cuadro 71-6 (pp. 2623-2624)",
                "Cuadro 71-7 (pp. 2629-2631)", "Cuadro 71-8 (p. 2634)",
                "Resumen farmacológico final (pp. 2641-2649)",
            ],
            "page_allocation_note": (
                "De las 65 páginas PDF, pp. 2587-2593 cubren principios de señalización, "
                "clasificación de inhibidores de cinasas y farmacocinética general (con "
                "aclaración explícita en p. 2590 de remitir pautas posológicas al prospecto "
                "FDA/NCCN); pp. 2593-2604 TKI de EGFR/HER2, ALK/ROS1/TRK, PDGFR/KIT/FGFR/MET/RET; "
                "pp. 2604-2609 vía Hedgehog y vía RAS/RAF/MEK; pp. 2609-2612 CDK4/6; "
                "pp. 2612-2619 BCR-ABL y BTK/SYK; pp. 2619-2626 JAK, inhibidores de angiogénesis "
                "VEGFR/multicinasa y vía PI3K/mTOR; pp. 2626-2631 inhibidores de proteasoma e "
                "inmunomoduladores IMiDs; pp. 2631-2638 PARP, BCL-2, moduladores epigenéticos "
                "(IDH1/2, EZH2, HDAC), selinexor, omacetaxina y venetoclax; pp. 2639-2651 "
                "perspectivas, tabla resumen de fármacos y bibliografía. El inventario real "
                "congelado asciende a 91 principios activos primarios (3 previos + 88 nuevos) "
                "y 77 interacciones (5 previas + 72 nuevas) frente a la estimación paramétrica "
                "previa +31/+39 de #1325."
            ),
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 31,
                "interactions": 39,
                "note": "Estimación previa en #1325; no es dato.",
            },
            "existing_loaded": {
                "families": 1,
                "active_ingredients": 3,
                "interactions": 5,
                "patient_context_rules": 1,
                "adverse_reactions": 3,
                "therapeutic_alternatives": 0,
                "ids": {
                    "families": ["FAM-INHIBIDORES-CINASA-ONCO"],
                    "active_ingredients": ["DRG-MIDOSTAURINA", "DRG-RIBOCICLIB", "DRG-VENETOCLAX"],
                    "interactions": [
                        "INT-T181-A5-064", "INT-T181-A5-065", "INT-T181-A5-066",
                        "INT-T181-A5-067", "INT-T181-A5-068",
                    ],
                    "patient_context_rules": ["CTX-T181-A5-036"],
                    "adverse_reactions": ["ADR-T181-A5-027", "ADR-T181-A5-028", "ADR-T181-A5-029"],
                },
            },
            "new_added_ch71": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch71": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-71"),
                "active_ingredients": ch71_unit["drugs_extracted"],
                "interactions": ch71_unit["interactions_count"],
                "patient_context_rules": ch71_unit["context_rules_count"],
                "adverse_reactions": ch71_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch71_unit["alternatives_count"],
            },
        },
        "dosing_breakdown_new_88": {
            "goodman_14e_numeric": [
                {
                    "drug_id": d["id"],
                    "inn_es": d["inn_es"],
                    "source_pages": d["source_pages"],
                }
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_label_for_goodman_null": fda_sources,
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH71,
        },
        "excluded_or_cross_chapter_compounds": {
            "already_loaded_in_other_chapters_reused": [
                "Inhibidores mTOR: DRG-EVEROLIMUS, DRG-SIROLIMUS (CH-39; reutilizados sin duplicar)",
                "Corticoides y moduladores de pH/CYP/QTc: DRG-DEXAMETASONA (CH-50); DRG-OMEPRAZOL, DRG-ESOMEPRAZOL, DRG-FAMOTIDINA, DRG-HIDROXIDO-AL-MG (CH-53); DRG-CLARITROMICINA, DRG-ERITROMICINA (CH-60); DRG-ITRACONAZOL, DRG-KETOCONAZOL, DRG-VORICONAZOL, DRG-FLUCONAZOL (CH-61); DRG-RIFAMPICINA (CH-65); DRG-CARBAMAZEPINA, DRG-FENITOINA, DRG-FENOBARBITAL (CH-20); DRG-MIDAZOLAM (CH-22); DRG-WARFARINA, DRG-CLOPIDOGREL (CH-36); DRG-SIMVASTATINA, DRG-ATORVASTATINA (CH-37); DRG-AMIODARONA, DRG-QUINIDINA (CH-34); DRG-PROPRANOLOL, DRG-METILFENIDATO (CH-14)",
            ],
            "other_primary_chapters_pending": [
                "Anticuerpos monoclonales citados en combinaciones con TKI/IMiDs (trastuzumab, pertuzumab, cetuximab, panitumumab, bevacizumab, ramucirumab, rituximab, obinutuzumab, daratumumab, elotuzumab, pembrolizumab, nivolumab, atezolizumab) -> CH-72",
                "Quimioterapia citotóxica clásica (gemcitabina, capecitabina, citarabina, daunorrubicina, azacitidina, decitabina, paclitaxel, oxaliplatino, 5-fluorouracilo, doxorrubicina, etopósido, topotecán, hidroxiurea, melfalán, ciclofosfamida) -> CH-70",
                "Hormonoterapia antineoplásica (letrozol, anastrozol, exemestano, fulvestrant, enzalutamida, abiraterona) -> CH-73",
                "Retinoides (tretinoína / ATRA en LPA junto a trióxido de arsénico) -> CH-75",
                "Factores de crecimiento hematopoyético (filgrastim, pegfilgrastim) -> CH-45",
            ],
            "excluded_investigational_or_non_monograph": [
                "Agentes experimentales en investigación clínica sin aprobación regulatoria citados en texto de mecanismo (p. ej., inhibidores SHP2, SOS1, inhibidores experimentales de MYC/WNT) — excluidos por política de cero inventos.",
            ],
        },
        "migration_file": f"supabase/migrations/{MIGRATION_PATH.name}",
        "governance": {
            "publication_status": "pending_clinical_approval",
            "rows_published": 0,
            "qx_writes": 0,
            "migration_applied": False,
            "presentations_modified": False,
            "patient_faq_modified": False,
            "dose_gate_intact": True,
        },
    }
    (CHAPTERS_DIR / "CH-71.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-71 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers), {cov['interactions_count']} interactions, "
        f"{cov['patient_context_rules_count']} ctx, {cov['adverse_reactions_count']} adr, "
        f"{cov['therapeutic_alternatives_count']} alt. covered_ids={len(covered_ids)}. "
        f"Action labels: {dict(action_label_counts)}. Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
