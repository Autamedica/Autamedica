#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-51.audit.json), and idempotent SQL delta migration
(20261229133300_vademecum_ch51.sql) for Goodman & Gilman 14e, Chapter 51:
Páncreas endocrino y farmacoterapia de la diabetes mellitus y la hipoglucemia
(pp. 1912-1959).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters existing CH-51 records (6 families, 10 published drugs,
  21 interactions, 24 context rules, 12 ADRs, 6 alternatives) or other chapters.
- Every inserted/updated row defaults to `pending_clinical_approval` (0 publications).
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
INVENTORY_JSON = DATA_DIR / "master_inventory.json"
INVENTORY_MD = DATA_DIR / "MASTER_INVENTORY.md"
SEED_SQL = ROOT_DIR / "supabase" / "seed_clinical_vademecum.sql"
MIGRATION_PATH = (
    ROOT_DIR
    / "supabase"
    / "migrations"
    / "20261229133300_vademecum_ch51.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch51_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch51_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 51 (pp. 1912-1959, Alvin C. Powers; "
    "David D'Alessio; APP-01 pp. 2890, 2911, 2917, 2918, 2942, 2943; Cap. 32 p. 1188; "
    "Cap. 37 pp. 1374-1376, 1385): inventario real congelado en 43 principios activos "
    "primarios (10 previos sin modificar publicados: DRG-DAPAGLIFLOZINA, "
    "DRG-EMPAGLIFLOZINA, DRG-GLIBENCLAMIDA, DRG-INSULINA-GLARGINA, DRG-INSULINA-NPH, "
    "DRG-LIRAGLUTIDA, DRG-METFORMINA, DRG-REPAGLINIDA, DRG-SEMAGLUTIDA, DRG-SITAGLIPTINA; "
    "+ 33 nuevos: 26 con dosis adulta numérica en Goodman 14e [Insulina regular, Insulina "
    "lispro, Insulina aspártica, Insulina glulisina, Insulina detemir, Insulina degludec, "
    "Glimepirida, Glipizida, Nateglinida, Pioglitazona, Rosiglitazona, Exenatida, "
    "Dulaglutida, Lixisenatida, Alogliptina, Linagliptina, Saxagliptina, Vildagliptina, "
    "Acarbosa, Miglitol, Canagliflozina, Ertugliflozina, Pramlintida, Colesevelam, "
    "Glucagón, Diazóxido], 2 con NULL en Goodman rellenados estrictamente desde openFDA "
    "con setid/fecha [Insulina humana inhalada (Afrezza), Dasiglucagón (Zegalogue)], y 5 "
    "retirados/discontinuados o no comercializados en EE. UU. bloqueados explícitamente en "
    "NULL [Fenformina, Buformina, Troglitazona, Albiglutida, Voglibosa] sin dosis adulta en "
    "Goodman ni etiqueta activa en openFDA/DailyMed), 12 familias (6 previas + 6 nuevas: "
    "FAM-MEGLITINIDAS, FAM-TIAZOLIDINEDIONAS, FAM-INHIBIDORES-ALFA-GLUCOSIDASA, "
    "FAM-ANALOGOS-AMILINA, FAM-AGONISTAS-GLUCAGON, FAM-ACTIVADORES-KATP; reutilizando "
    "FAM-RESINAS-ACIDOS-BILIARES de CH-37 para Colesevelam), 93 interacciones (21 previas + 72 nuevas sin duplicar ninguno "
    "de los pares previos que tocan CH-51 y con 0 stubs de otros capítulos), 46 reglas de "
    "contexto (24 previas + 22 nuevas), 28 RAM (12 previas + 16 nuevas) y 18 alternativas "
    "terapéuticas (6 previas + 12 nuevas). Pasireotida (CH-50) se preserva en su capítulo "
    "primario; Bromocriptina (CH-15/CH-21/CH-46), Octreótido/Lanreótido (CH-46/CH-54) y "
    "Teduglutida (CH-54) quedan diferidos a sus capítulos primarios sin duplicar. Todo lo "
    "nuevo queda en pending_clinical_approval (0 publicaciones, 0 escrituras en qx)."
)

FDA_SOURCES_CH51 = [
    {
        "drug_id": "DRG-INSULINA-INHALADA",
        "inn_es": "Insulina humana inhalada",
        "label_drug": "AFREZZA (insulin human inhalation powder, metered)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1928, 1930, 1950-1951 (describe inicio <0.5 h, pico 1-2 h, duración 3 h y contraindicación en fumadores/neumopatía sin dosis numérica por cartucho)",
        "set_id": "29f4637b-e204-425b-b89c-7238008d8c10",
        "published_date": "2026-05-30",
        "dailymed_published_date": "2026-06-26",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:29f4637b-e204-425b-b89c-7238008d8c10",
    },
    {
        "drug_id": "DRG-DASIGLUCAGON",
        "inn_es": "Dasiglucagón",
        "label_drug": "ZEGALOGUE (dasiglucagon injection, solution)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 1953 (describe análogo de glucagón con 7 sustituciones en jeringa precargada/autoinyector sin indicar la cifra 0.6 mg SC)",
        "set_id": "14704879-872c-4967-8779-04a3bbdfb4e6",
        "published_date": "2023-01-01",
        "dailymed_published_date": "2026-06-17",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:14704879-872c-4967-8779-04a3bbdfb4e6",
    },
]

BLOCKED_NULL_CH51 = [
    {
        "drug_id": "DRG-FENFORMINA",
        "inn_es": "Fenformina",
        "goodman_pages": "pp. 1936-1938",
        "reason": (
            "Biguanida retirada del mercado en la década de 1970 por tasas inaceptables de "
            "acidosis láctica (Goodman 14e pp. 1936-1938); sin dosis adulta en Goodman, HTTP "
            "404 en openFDA y 0 registros en DailyMed. Bloqueada explícitamente en NULL para "
            "preservar el dose gate."
        ),
    },
    {
        "drug_id": "DRG-BUFORMINA",
        "inn_es": "Buformina",
        "goodman_pages": "pp. 1936-1938",
        "reason": (
            "Biguanida retirada del mercado en la década de 1970 por tasas inaceptables de "
            "acidosis láctica (Goodman 14e pp. 1936-1938); sin dosis adulta en Goodman, HTTP "
            "404 en openFDA y 0 registros en DailyMed. Bloqueada explícitamente en NULL para "
            "preservar el dose gate."
        ),
    },
    {
        "drug_id": "DRG-TROGLITAZONA",
        "inn_es": "Troglitazona",
        "goodman_pages": "pp. 1938, 1940",
        "reason": (
            "Tiazolidinediona retirada del comercio en el año 2000 por hepatotoxicidad grave "
            "(Goodman 14e pp. 1938, 1940); sin dosis adulta en Goodman, HTTP 404 en openFDA y "
            "0 registros en DailyMed. Bloqueada explícitamente en NULL para preservar el dose gate."
        ),
    },
    {
        "drug_id": "DRG-ALBIGLUTIDA",
        "inn_es": "Albiglutida",
        "goodman_pages": "p. 1941",
        "reason": (
            "Agonista del receptor GLP-1 previamente aprobado por FDA pero ya no comercializado "
            "en Estados Unidos (Goodman 14e p. 1941; ausente del Cuadro 51-5 sin cifra "
            "posológica); HTTP 404 en openFDA y 0 registros en DailyMed. Bloqueada explícitamente "
            "en NULL para preservar el dose gate."
        ),
    },
    {
        "drug_id": "DRG-VOGLIBOSA",
        "inn_es": "Voglibosa",
        "goodman_pages": "pp. 1944, 1955",
        "reason": (
            "Inhibidor de la α-glucosidasa citado en Goodman 14e (pp. 1944, 1955) como no "
            "disponible en Estados Unidos sin aportar dosis numérica adulta; HTTP 404 en "
            "openFDA y 0 registros en DailyMed. Bloqueada explícitamente en NULL para preservar "
            "el dose gate."
        ),
    },
]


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
        f"- **Publicación:** `{cov['publication_approved_published']}` aprobados por curaduría + `{cov['publication_pending_total']}` pendientes (`{cov['publication_pending_no_adult_dosing']}` sin dosis adulta cuantificada, incluidos `{cov['publication_appendix_only_pending']}` solo de apéndice; `{cov['publication_pending_extracted_review']}` en revisión)",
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


def _write_ch51_migration(ch51_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH51)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261229133300_vademecum_ch51.sql",
        "-- Ref: #1333 (Vademécum Nivel 1 Tanda 1 — completar CH-51)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 51 (pp. 1912-1959),",
        "--         con relleno exclusivo de NULL adulto vía openFDA (setid/fecha).",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing 299 published rows (incl. the 10",
        "--     pre-existing CH-51 drugs) remain untouched.",
        "--   * 5 withdrawn/discontinued/non-US blocked molecules (Fenformina, Buformina,",
        "--     Troglitazona, Albiglutida, Voglibosa) keep guardia_adult_dosing = NULL",
        "--     and dosing_source = NULL (dose gate intact).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 1) Update CH-51 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch51_unit),
        "",
        "-- 2) Insert 6 new CH-51 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend(["", "-- 3) Insert 33 new CH-51 active ingredients (26 Goodman 14e, 2 FDA label, 5 blocked NULL)."])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend(["", "-- 4) Insert 72 new CH-51 interactions (pending_clinical_approval, zero pair duplicates)."])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", "-- 5) Insert 22 new CH-51 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", "-- 6) Insert 16 new CH-51 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", "-- 7) Insert 12 new CH-51 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch51$",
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
        "    v_prev_pub int;",
        "    v_new_fams_pend int;",
        "    v_new_ints_pend int;",
        "    v_new_ctx_pend int;",
        "    v_new_adr_pend int;",
        "    v_new_alt_pend int;",
        "BEGIN",
        "    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count",
        "    INTO v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt",
        "    FROM public.vademecum_chapters WHERE id = 'CH-51';",
        "",
        "    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        "       OR v_ch_drugs <> 43 OR v_ch_ints <> 93 OR v_ch_ctx <> 46 OR v_ch_adr <> 28 OR v_ch_alt <> 18 THEN",
        "        RAISE EXCEPTION 'CH-51 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> 299 THEN",
        "        RAISE EXCEPTION 'CH-51 migration must publish 0 rows (expected 299 approved_published, got %)', v_pub_total;",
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
        "    IF v_new_pend <> 33 OR v_new_goodman <> 26 OR v_new_fda <> 2 OR v_new_blocked <> 5 THEN",
        "        RAISE EXCEPTION 'CH-51 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        "    ) <> 5 THEN",
        "        RAISE EXCEPTION 'CH-51 blocked drugs must keep NULL dosing and stay pending';",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_prev_pub",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE id IN (",
        "        'DRG-DAPAGLIFLOZINA', 'DRG-EMPAGLIFLOZINA', 'DRG-GLIBENCLAMIDA',",
        "        'DRG-INSULINA-GLARGINA', 'DRG-INSULINA-NPH', 'DRG-LIRAGLUTIDA',",
        "        'DRG-METFORMINA', 'DRG-REPAGLINIDA', 'DRG-SEMAGLUTIDA', 'DRG-SITAGLIPTINA'",
        "    )",
        "      AND publication_status = 'approved_published'",
        "      AND dosing_source = 'Goodman 14e'",
        "      AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NOT NULL;",
        "",
        "    IF v_prev_pub <> 10 THEN",
        "        RAISE EXCEPTION 'CH-51 pre-existing 10 published drugs must remain intact (got %)', v_prev_pub;",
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
        "    IF v_new_fams_pend <> 6 OR v_new_ints_pend <> 72 OR v_new_ctx_pend <> 22 OR v_new_adr_pend <> 16 OR v_new_alt_pend <> 12 THEN",
        "        RAISE EXCEPTION 'CH-51 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch51$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-51",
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
                f"CH-51 merge mutated pre-existing rows in {tbl}: updated={st['updated']}"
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
        print(f"CH-51 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Also verify every non-NULL new drug matches has_actual_adult_dose strictly
    for d in INGREDIENTS:
        dose = d.get("guardia_adult_dosing")
        if dose is not None and not vv.has_actual_adult_dose(dose):
            print(f"CH-51 DOSE GATE FAILURE: {d['id']} fails has_actual_adult_dose: {dose}", file=sys.stderr)
            return 1

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch51_unit = next(u for u in inventory["units"] if u["id"] == "CH-51")
    _write_ch51_migration(ch51_unit)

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
        "issue_ref": "#1333",
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 51: Páncreas endocrino y farmacoterapia de la diabetes mellitus y la hipoglucemia",
            "authors": "Alvin C. Powers; David D'Alessio",
            "pages_pdf": "1912-1959",
            "page_count": 48,
            "appendix_i_pages_used": [2890, 2911, 2917, 2918, 2942, 2943],
            "cross_chapter_pages_consulted": [1184, 1185, 1188, 1374, 1375, 1376, 1385, 1735, 1736, 1737, 1755, 1756],
            "page_allocation_note": (
                "De las 48 páginas PDF, 15 págs cubren fisiología de islotes, señalización de "
                "insulina, fisiopatología, diagnóstico y metas ADA (pp. 1912-1926), 7 págs la "
                "farmacología clínica de insulinas, CSII, CAD y hospitalizados (pp. 1927-1933), "
                "19 págs los hipoglucemiantes orales, incretinas, SGLT2i, amilina, resinas, "
                "algoritmos y costos (pp. 1934-1952), 2 págs el tratamiento de la hipoglucemia "
                "y otros fármacos pancreáticos (pp. 1953-1954), 3 págs el cuadro resumen de "
                "medicamentos (pp. 1954-1957) y 3 págs bibliografía (pp. 1957-1959). El "
                "inventario real congelado asciende a 43 principios activos (10 previos + 33 "
                "nuevos) y 93 interacciones (21 previas + 72 nuevas) frente a la estimación "
                "paramétrica previa +29/+34 de #1325."
            ),
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 29,
                "interactions": 34,
                "note": "Estimación previa en #1325; no es dato.",
            },
            "existing_loaded": {
                "families": 6,
                "active_ingredients": 10,
                "interactions": 21,
                "patient_context_rules": 24,
                "adverse_reactions": 12,
                "therapeutic_alternatives": 6,
            },
            "new_added_ch51": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch51": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-51"),
                "active_ingredients": ch51_unit["drugs_extracted"],
                "interactions": ch51_unit["interactions_count"],
                "patient_context_rules": ch51_unit["context_rules_count"],
                "adverse_reactions": ch51_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch51_unit["alternatives_count"],
            },
        },
        "dosing_breakdown_new_33": {
            "goodman_14e_numeric": [
                {
                    "drug_id": d["id"],
                    "inn_es": d["inn_es"],
                    "source_pages": d["source_pages"],
                }
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_label_for_goodman_null": FDA_SOURCES_CH51,
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH51,
        },
        "existing_ch51_untouched": {
            "published_drugs_10": [
                "DRG-DAPAGLIFLOZINA",
                "DRG-EMPAGLIFLOZINA",
                "DRG-GLIBENCLAMIDA",
                "DRG-INSULINA-GLARGINA",
                "DRG-INSULINA-NPH",
                "DRG-LIRAGLUTIDA",
                "DRG-METFORMINA",
                "DRG-REPAGLINIDA",
                "DRG-SEMAGLUTIDA",
                "DRG-SITAGLIPTINA",
            ],
            "families_6": [
                "FAM-AGONISTAS-GLP1",
                "FAM-BIGUANIDAS",
                "FAM-INHIBIDORES-DPP4",
                "FAM-INHIBIDORES-SGLT2",
                "FAM-INSULINAS",
                "FAM-SULFONILUREAS",
            ],
            "interactions_21": [
                "INT-T181-A1-001", "INT-T181-A1-002", "INT-T181-A1-003",
                "INT-T181-A1-005", "INT-T181-A1-006", "INT-T181-A1-007",
                "INT-T181-A1-008", "INT-T181-A1-009", "INT-T181-A1-010",
                "INT-T181-A1-011", "INT-T181-A1-012", "INT-T181-A1-013",
                "INT-T181-A1-014", "INT-T181-A1-015", "INT-T181-A1-016",
                "INT-T181-A1-017", "INT-T181-A1-018", "INT-T181-A1-019",
                "INT-T181-A1-020", "INT-T181-A1-021", "INT-T181-A1-022",
            ],
            "cross_chapter_interactions_preserving_ch51_23": [
                "INT-APP02-014", "INT-APP02-027", "INT-CH14-025", "INT-CH14-066",
                "INT-CH14-067", "INT-CH14-068", "INT-CH30-011", "INT-CH36-013",
                "INT-CH42-013", "INT-CH50-017", "INT-CH50-018", "INT-CH50-019",
                "INT-CH50-020", "INT-CH50-021", "INT-CH50-038", "INT-CH50-042",
                "INT-CH57-003", "INT-CH57-004", "INT-CH57-005", "INT-T181-A1-004",
                "INT-T181-A1-039", "INT-T181-A2-044", "INT-T181-A5-031",
            ],
        },
        "excluded_or_cross_chapter_compounds": {
            "already_loaded_in_other_chapters_reused": [
                "DRG-PASIREOTIDA -> CH-50 (análogo de somatostatina explícitamente remitido al Cap. 50, pp. 1954, 1957)",
                "DRG-RIFAMPICINA -> CH-65; DRG-GEMFIBROZILO, DRG-SIMVASTATINA, DRG-COLESTIRAMINA, DRG-NIACINA -> CH-37",
                "DRG-WARFARINA, DRG-CLOPIDOGREL -> CH-36; DRG-FENITOINA -> CH-20; DRG-VERAPAMILO, DRG-NIFEDIPINO -> CH-31",
                "DRG-LEVOTIROXINA -> CH-47; DRG-DIGOXINA -> CH-33; DRG-PROPRANOLOL, DRG-METILDOPA -> CH-14",
                "DRG-CIMETIDINA, DRG-RANITIDINA -> CH-53; DRG-FUROSEMIDA -> CH-29; DRG-PROBENECID -> CH-42",
                "DRG-CLORANFENICOL, DRG-CLARITROMICINA, DRG-TELITROMICINA -> CH-60; DRG-ITRACONAZOL, DRG-KETOCONAZOL -> CH-61",
                "DRG-TRIMETOPRIMA -> CH-57; DRG-CICLOSPORINA -> CH-39; DRG-NEFAZODONA -> CH-18; DRG-RITONAVIR, DRG-ATAZANAVIR -> CH-64",
            ],
            "other_primary_chapters_pending": [
                "Bromocriptina -> CH-15/CH-21/CH-46 (agonista dopaminérgico D2 con indicación principal en Parkinson e hiperprolactinemia; CH-51 p. 1947 remite explícitamente a caps. 15, 21 y 46 y resume formulación de dosis baja 0.8 mg [1.6-4.8 mg/día] para DM2, ausente del Cuadro Resumen CH-51)",
                "Octreótido, Lanreótido -> CH-46/CH-54 (análogos de somatostatina explícitamente remitidos a cap. 54 en CH-51 p. 1954 y sin pauta numérica en CH-51; su monografía completa reside en CH-46 pp. 1735-1736, 1755 y CH-54 pp. 2055-2056, 2083)",
                "Teduglutida -> CH-54 (análogo de GLP-2 para síndrome de intestino corto, explícitamente remitido al Cap. 54 en p. 1940)",
            ],
            "excluded_experimental_or_non_monograph": [
                "Hormonas/péptidos endógenos sin preparado terapéutico en CH-51: Amilina endógena (IAPP), Péptido C, Proinsulina, GIP, GLP-1 nativo, GLP-2, Grelina, Somatostatina nativa (t1/2 3-6 min impide uso terapéutico, p. 1954), Polipéptido pancreático.",
                "Compuesto natural preclínico/experimental: Florizina (inhibidor SGLT no selectivo de prueba de principio animal, p. 1945).",
                "Clases en investigación sin molécula nombrada ni posología en CH-51 p. 1952: anticuerpos anti-CD3, coagonistas GLP-1/GIP o GLP-1/glucagón, activadores de glucocinasa, inhibidores de 11β-HSD1, agonistas GPR40, inhibidores duales SGLT1/SGLT2.",
                "Tóxico histórico no terapéutico: Piriminil (raticida mencionado en Cuadro 51-2 p. 1921).",
            ],
        },
        "deferred_cross_chapter_interactions": [
            "Colesevelam x Etinilestradiol / anticonceptivos orales (reducción de absorción GI, p. 1947) — pendiente PR CH-48",
            "Agonistas GLP-1 x Anticonceptivos orales (retraso de vaciamiento gástrico que altera absorción rápida, p. 1943) — pendiente PR CH-48",
            "Sulfonilureas x Isoniazida / Estrógenos / Andrógenos / Fenotiazinas (alteración de control glucémico, p. 1936) — pendiente PRs CH-65, CH-48, CH-49, CH-19",
        ],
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
    (CHAPTERS_DIR / "CH-51.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-51 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers), {cov['interactions_count']} interactions, "
        f"{cov['patient_context_rules_count']} ctx, {cov['adverse_reactions_count']} adr, "
        f"{cov['therapeutic_alternatives_count']} alt. Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
