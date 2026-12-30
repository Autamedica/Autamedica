#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-75.audit.json), and idempotent SQL delta migration
(20261230147200_vademecum_ch75.sql) for Goodman & Gilman 14e, Chapter 75:
Farmacología dermatológica (pp. 2760-2821, Matthew J. Sewell; Dean S. Morrell).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters existing records from other chapters (updated: 0).
- Every inserted/updated row defaults to `pending_clinical_approval` (0 publications).
"""

from __future__ import annotations

import json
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
    / "20261230147200_vademecum_ch75.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch75_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTION_ACTION_REGISTRY,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch75_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 75 (pp. 2760-2821, Matthew J. Sewell; "
    "Dean S. Morrell): inventario real congelado en 56 principios activos primarios nuevos "
    "(0 previos en CH-75; 10 con dosis adulta numérica en Goodman 14e [Isotretinoína, "
    "Acitretina, Etretinato, Bexaroteno, Flurandrenolida, Calcipotriol, Metoxsaleno, "
    "Mafenida, Bimekizumab, Tralokinumab], 14 con NULL en Goodman rellenados estrictamente "
    "desde etiquetas Rx verificadas en openFDA con setid/fecha [Tazaroteno, Clobetasol, "
    "Halobetasol, Ácido aminolevulínico, Sareciclina, Permetrina, Spinosad, Podofilox, "
    "Imiquimod, Tirbanibulina, Apremilast, Deucravacitinib, Lebrikizumab, Capsaicina], y "
    "32 tópicos cualitativos o retirados/no comercializados bloqueados explícitamente en "
    "NULL sin inventar dosis), 12 familias nuevas (reutilizando FAM-VITAMINA-D, "
    "FAM-SULFONAMIDAS, FAM-FLUOROQUINOLONAS, FAM-TETRACICLINAS, "
    "FAM-INMUNOSUPRESORES-CNI-MTOR y FAM-INHIBIDORES-PDE4), 45 interacciones clasificadas "
    "con las 6 etiquetas de acción médica (#1431: NO DAR / EVITAR / NO SIRVE / AJUSTAR "
    "DOSIS / SEPARAR HORARIOS / VIGILAR) + condición en la misma línea y mapeo documentado "
    "a severity_tier (0 duplicados semánticos, 0 familias huérfanas, 0 stubs), 26 reglas "
    "de contexto paciente (incluyendo retinoides, metotrexato dermatológico y tópicos con "
    "absorción sistémica), 20 RAM y 14 alternativas terapéuticas. Moléculas ya cargadas en "
    "otros capítulos (Metotrexato, Ciclosporina, Tacrolimús, Ácido salicílico, Betametasona, "
    "Hidrocortisona, Triamcinolona, Mometasona, Fluticasona, Fluocinolona/Bimatoprost/"
    "Verteporfina [CH-74], Ivermectina, Dupilumab, etc.) se reutilizan sin modificar; "
    "moléculas primarias de capítulos pendientes (CH-39, CH-32, CH-49, CH-61, CH-62, CH-65, "
    "CH-66, CH-70/71/72, CH-12) quedan diferidas sin duplicar. Todo lo nuevo permanece en "
    "pending_clinical_approval (0 publicaciones, 0 escrituras en qx)."
)

FDA_SOURCES_CH75 = [
    {
        "drug_id": "DRG-TAZAROTENO",
        "inn_es": "Tazaroteno",
        "label_drug": "TAZORAC (tazarotene cream 0.05%, 0.1%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2769, 2772 (indica crema/gel 0.05%-0.1%, espuma 0.1%, loción 0.045% sin dosis en masa por área)",
        "set_id": "021744d1-a6d7-4ad6-99c2-7187c24e64c6",
        "published_date": "2026-11-04",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:021744d1-a6d7-4ad6-99c2-7187c24e64c6",
    },
    {
        "drug_id": "DRG-CLOBETASOL",
        "inn_es": "Clobetasol (propionato de clobetasol)",
        "label_drug": "Clobetasol Propionate Ointment 0.05%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2767-2768 (Cuadro 75-3 indica 0.05% clase 1 / 0.025% clase 2 sin techo numérico semanal en gramos)",
        "set_id": "032f1f4e-1f1c-409a-8fac-6449ee543caa",
        "published_date": "2026-08-07",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:032f1f4e-1f1c-409a-8fac-6449ee543caa",
    },
    {
        "drug_id": "DRG-HALOBETASOL",
        "inn_es": "Halobetasol (propionato de halobetasol)",
        "label_drug": "Halobetasol Propionate Ointment 0.05%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2767-2768 (Cuadro 75-3 indica 0.05% clase 1 / 0.01% clase 2 sin límite semanal de 50 g)",
        "set_id": "14766ad1-d61d-4838-92e1-849a929f4dbd",
        "published_date": "2024-05-29",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:14766ad1-d61d-4838-92e1-849a929f4dbd",
    },
    {
        "drug_id": "DRG-ACIDO-AMINOLEVULINICO",
        "inn_es": "Ácido aminolevulínico (δ-ALA tópico para PDT)",
        "label_drug": "LEVULAN KERASTICK (aminolevulinic acid HCl topical solution 20%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2775, 2777 (describe PDT con δ-ALA sin cantidad numérica por aplicador)",
        "set_id": "e45cc371-9ebc-4904-12bc-65cb4e2817ad",
        "published_date": "2024-09-12",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:e45cc371-9ebc-4904-12bc-65cb4e2817ad",
    },
    {
        "drug_id": "DRG-SARECICLINA",
        "inn_es": "Sareciclina",
        "label_drug": "SEYSARA (sarecycline tablets 60 mg, 100 mg, 150 mg)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2782 (describe tetraciclina de espectro estrecho para acné sin dosis numérica por peso)",
        "set_id": "b200957c-3004-4988-be97-9fd619a83649",
        "published_date": "2024-06-05",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:b200957c-3004-4988-be97-9fd619a83649",
    },
    {
        "drug_id": "DRG-PERMETRINA",
        "inn_es": "Permetrina",
        "label_drug": "Permethrin Cream 5%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2789 (indica crema 5% escabiosis y 1% pediculosis sin cantidad adulta en gramos)",
        "set_id": "0c92aca1-0daa-4b24-9348-f9d42fec478a",
        "published_date": "2026-03-04",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0c92aca1-0daa-4b24-9348-f9d42fec478a",
    },
    {
        "drug_id": "DRG-SPINOSAD",
        "inn_es": "Spinosad",
        "label_drug": "Spinosad Topical Suspension 0.9%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2789 (indica suspensión tópica 0.9% sin volumen numérico/concentración en mg/g)",
        "set_id": "0d6e2507-3669-441e-b5ba-86087fd2955d",
        "published_date": "2024-01-29",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0d6e2507-3669-441e-b5ba-86087fd2955d",
    },
    {
        "drug_id": "DRG-PODOFILOX",
        "inn_es": "Podofilox (podofilotoxina)",
        "label_drug": "Podofilox Topical Solution 0.5%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2792 (indica solución/gel 0.5% 2x/día x 3 días hasta 4 ciclos sin límite máximo 0.5 mL/día)",
        "set_id": "6af07697-5203-43e0-ba35-83683af851c3",
        "published_date": "2023-02-28",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:6af07697-5203-43e0-ba35-83683af851c3",
    },
    {
        "drug_id": "DRG-IMIQUIMOD",
        "inn_es": "Imiquimod",
        "label_drug": "Imiquimod Cream 5% (unit-dose packets 250 mg / 12.5 mg)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2794 (indica concentraciones 2.5%-5% y máx. 36 sobres sin masa en mg por sobre)",
        "set_id": "1505cf54-37da-4b2b-9812-6ffd6a01a7c7",
        "published_date": "2025-09-30",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:1505cf54-37da-4b2b-9812-6ffd6a01a7c7",
    },
    {
        "drug_id": "DRG-TIRBANIBULINA",
        "inn_es": "Tirbanibulina",
        "label_drug": "KLISYRI (tirbanibulin ointment 1%, unit-dose packet 2.5 mg/250 mg or 3.5 mg/350 mg)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2792 (indica ungüento 1% 1x/día x 5 días en ≤25 cm2 sin masa numérica por sobre)",
        "set_id": "589c8de8-b773-4d47-b60c-48471806cccc",
        "published_date": "2026-06-24",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:589c8de8-b773-4d47-b60c-48471806cccc",
    },
    {
        "drug_id": "DRG-APREMILAST",
        "inn_es": "Apremilast",
        "label_drug": "OTEZLA (apremilast 30 mg BID / XR 75 mg QD)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2800 (describe inhibidor oral de PDE4 para psoriasis/Behçet sin pauta en mg)",
        "set_id": "f6b1f516-4972-4d82-bced-113e47b41cc5",
        "published_date": "2026-09-02",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:f6b1f516-4972-4d82-bced-113e47b41cc5",
    },
    {
        "drug_id": "DRG-DEUCRAVACITINIB",
        "inn_es": "Deucravacitinib",
        "label_drug": "SOTYKTU (deucravacitinib 6 mg tablets)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2802 (citado en estudios clínicos para psoriasis sin dosis numérica)",
        "set_id": "ff4d7258-5068-4cdf-9692-8cae04c3198e",
        "published_date": "2026-12-18",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:ff4d7258-5068-4cdf-9692-8cae04c3198e",
    },
    {
        "drug_id": "DRG-LEBRIKIZUMAB",
        "inn_es": "Lebrikizumab",
        "label_drug": "EBGLYSS (lebrikizumab-lbkz 250 mg/2 mL SC)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2802 (citado en estudios clínicos para dermatitis atópica sin dosis numérica)",
        "set_id": "7a774ea2-acde-4aaa-9a8f-ccba5a5b1d5f",
        "published_date": "2026-09-30",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:7a774ea2-acde-4aaa-9a8f-ccba5a5b1d5f",
    },
    {
        "drug_id": "DRG-CAPSAICINA",
        "inn_es": "Capsaicina",
        "label_drug": "QUTENZA (capsaicin 8% topical system, 179 mg / 640 mcg per cm2)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2808 (indica crema/gel/parche por prescripción para neuralgia posherpética sin dosis en mg)",
        "set_id": "3ffbbcb0-ad93-4f15-bb38-5da76a71c735",
        "published_date": "2026-07-07",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:3ffbbcb0-ad93-4f15-bb38-5da76a71c735",
    },
]

BLOCKED_NULL_CH75 = [
    {
        "drug_id": d["id"],
        "inn_es": d["inn_es"],
        "goodman_pages": d["source_pages"],
        "reason": (
            "Retirado/no disponible comercialmente en EE. UU. (openFDA/DailyMed sin etiqueta activa con dosis numérica)"
            if d["id"] in {"DRG-MEBUTATO-DE-INGENOL", "DRG-MEQUINOL", "DRG-MONOBENZONA", "DRG-LINDANO", "DRG-METILAMINOLEVULINATO"}
            else "Formulación tópica cualitativa ('capa delgada' / concentración %) sin cantidad numérica de masa/volumen por dosis en Goodman 14e ni en Dosage & Administration de openFDA/DailyMed; bloqueada explícitamente en NULL para preservar el dose gate."
        ),
    }
    for d in INGREDIENTS
    if d.get("guardia_adult_dosing") is None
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


def _write_ch75_migration(ch75_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    n_goodman = sum(1 for d in INGREDIENTS if d.get("dosing_source") == "Goodman 14e")
    n_fda = sum(1 for d in INGREDIENTS if d.get("dosing_source") == "FDA label")
    n_blocked = sum(1 for d in INGREDIENTS if d.get("guardia_adult_dosing") is None)
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH75)

    lines = [
        "-- ============================================================================",
        f"-- Migration: {MIGRATION_PATH.name}",
        "-- Ref: #1472 (Vademécum Nivel 2 — completar CH-75 farmacología dermatológica)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 75 (pp. 2760-2821),",
        "--         con relleno exclusivo de NULL adulto vía openFDA (setid/fecha).",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing published baseline (299 replay / 531 qx) remains untouched.",
        f"--   * {n_blocked} qualitative/withdrawn/discontinued molecules keep",
        "--     guardia_adult_dosing = NULL and dosing_source = NULL (dose gate intact).",
        "--   * All 45 interactions carry one of the 6 medical action labels (#1431:",
        "--     NO DAR / EVITAR / NO SIRVE / AJUSTAR DOSIS / SEPARAR HORARIOS / VIGILAR)",
        "--     plus one-line condition in action_now, mapped cleanly to severity_tier.",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 0) Capture pre-existing approved_published baseline (299 in clean replay, 531 in qx).",
        "DO $capture_pub_baseline$",
        "DECLARE",
        "    v_pub_before int;",
        "BEGIN",
        "    SELECT count(*) INTO v_pub_before",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE publication_status = 'approved_published';",
        "    IF v_pub_before NOT IN (299, 531) THEN",
        "        RAISE EXCEPTION 'CH-75 migration unexpected approved_published baseline before insert (expected 299 replay or 531 qx, got %)', v_pub_before;",
        "    END IF;",
        "    PERFORM set_config('autamedica.ch75_pub_before', v_pub_before::text, true);",
        "END $capture_pub_baseline$;",
        "",
        "-- 1) Update CH-75 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch75_unit),
        "",
        f"-- 2) Insert {len(FAMILIES)} new CH-75 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend([
        "",
        f"-- 3) Insert {len(INGREDIENTS)} new CH-75 active ingredients ({n_goodman} Goodman 14e, {n_fda} FDA label, {n_blocked} blocked NULL).",
    ])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend([
        "",
        f"-- 4) Insert {len(INTERACTIONS)} new CH-75 interactions (6 action labels #1431, pending_clinical_approval).",
    ])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", f"-- 5) Insert {len(CONTEXT_RULES)} new CH-75 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", f"-- 6) Insert {len(ADVERSE_REACTIONS)} new CH-75 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", f"-- 7) Insert {len(THERAPEUTIC_ALTERNATIVES)} new CH-75 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch75$",
        "DECLARE",
        "    v_ch_status text;",
        "    v_ch_pub text;",
        "    v_ch_drugs int;",
        "    v_ch_ints int;",
        "    v_ch_ctx int;",
        "    v_ch_adr int;",
        "    v_ch_alt int;",
        "    v_pub_before int;",
        "    v_pub_total int;",
        "    v_new_pend int;",
        "    v_new_goodman int;",
        "    v_new_fda int;",
        "    v_new_blocked int;",
        "    v_new_fams_pend int;",
        "    v_new_ints_pend int;",
        "    v_new_ctx_pend int;",
        "    v_new_adr_pend int;",
        "    v_new_alt_pend int;",
        "BEGIN",
        "    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count",
        "    INTO v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt",
        "    FROM public.vademecum_chapters WHERE id = 'CH-75';",
        "",
        f"    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        f"       OR v_ch_drugs <> {len(INGREDIENTS)} OR v_ch_ints <> {len(INTERACTIONS)} OR v_ch_ctx <> {len(CONTEXT_RULES)} OR v_ch_adr <> {len(ADVERSE_REACTIONS)} OR v_ch_alt <> {len(THERAPEUTIC_ALTERNATIVES)} THEN",
        "        RAISE EXCEPTION 'CH-75 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    v_pub_before := current_setting('autamedica.ch75_pub_before')::int;",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> v_pub_before OR v_pub_total NOT IN (299, 531) THEN",
        "        RAISE EXCEPTION 'CH-75 migration must publish 0 rows (expected unchanged baseline % [299 replay / 531 qx], got %)', v_pub_before, v_pub_total;",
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
        f"    IF v_new_pend <> {len(INGREDIENTS)} OR v_new_goodman <> {n_goodman} OR v_new_fda <> {n_fda} OR v_new_blocked <> {n_blocked} THEN",
        "        RAISE EXCEPTION 'CH-75 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        f"    ) <> {n_blocked} THEN",
        "        RAISE EXCEPTION 'CH-75 blocked drugs must keep NULL dosing and stay pending';",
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
        f"    IF v_new_fams_pend <> {len(FAMILIES)} OR v_new_ints_pend <> {len(INTERACTIONS)} OR v_new_ctx_pend <> {len(CONTEXT_RULES)} OR v_new_adr_pend <> {len(ADVERSE_REACTIONS)} OR v_new_alt_pend <> {len(THERAPEUTIC_ALTERNATIVES)} THEN",
        "        RAISE EXCEPTION 'CH-75 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch75$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-75",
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
                f"CH-75 merge mutated pre-existing rows in {tbl}: updated={st['updated']}"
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
        print(f"CH-75 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Strict dose gate check on every new CH-75 drug
    for d in INGREDIENTS:
        dose = d.get("guardia_adult_dosing")
        if dose is not None and not vv.has_actual_adult_dose(dose):
            print(f"CH-75 DOSE GATE FAILURE: {d['id']} fails has_actual_adult_dose: {dose}", file=sys.stderr)
            return 1

    # Verify zero orphan target families across covered numeric-dose + trigger drugs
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
    orphan = {
        it["target_family_id"]
        for it in interactions
        if it.get("validation_status") == "validated"
        and it.get("drug_a_id") in covered_ids
        and it.get("target_family_id")
        and it["target_family_id"] not in covered_fams
    }
    if orphan:
        print(f"CH-75 ORPHAN TARGET FAMILIES: {orphan}", file=sys.stderr)
        return 1

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch75_unit = next(u for u in inventory["units"] if u["id"] == "CH-75")
    _write_ch75_migration(ch75_unit)

    action_label_counts = dict(Counter(r["action_label"] for r in INTERACTION_ACTION_REGISTRY))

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
        "issue_ref": "#1472",
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 75: Farmacología dermatológica",
            "authors": "Matthew J. Sewell; Dean S. Morrell",
            "pages_pdf": "2760-2821",
            "page_count": 62,
            "page_allocation_note": (
                "De las 62 páginas PDF (pp. 2760-2821), 7 págs cubren principios de estructura "
                "epidérmica, absorción percutánea y vehículos (pp. 2760-2766), 3 págs glucocorticoides "
                "tópicos/sistémicos (Cuadro 75-3 pp. 2767-2769), 5 págs retinoides tópicos y sistémicos "
                "(Cuadros 75-4 y 75-5 pp. 2769-2773), 4 págs análogos de vitamina D y fotoquimioterapia "
                "PUVA/ECP/PDT (Cuadro 75-6 pp. 2773-2777), 4 págs filtros solares y antihistamínicos "
                "(pp. 2778-2781), 9 págs antimicrobianos, antimicóticos, antivirales, ectoparasiticidas "
                "y antipalúdicos (pp. 2781-2789), 15 págs citotóxicos, inmunodepresores, biológicos "
                "psoriasis/dermatitis atópica, PDE4, JAK/TYK2, IVIG y antineoplásicos cutáneos "
                "(Cuadros 75-10 y 75-11 pp. 2790-2804), 5 págs prurito, queratolíticos, pelo, "
                "hiperpigmentación, diversos y cicatrización (pp. 2804-2808), 8 págs cuadro resumen "
                "(pp. 2809-2816) y 5 págs bibliografía (pp. 2817-2821). El inventario real congelado "
                "asciende a 56 principios activos primarios nuevos (0 previos; DRG-FLUOCINOLONA se reutiliza desde CH-74) y 45 interacciones frente "
                "a la estimación paramétrica previa +32/+40 de #1325."
            ),
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 32,
                "interactions": 40,
                "note": "Estimación previa en #1325; no es dato.",
            },
            "existing_loaded": {
                "families": 0,
                "active_ingredients": 0,
                "interactions": 0,
                "patient_context_rules": 0,
                "adverse_reactions": 0,
                "therapeutic_alternatives": 0,
            },
            "new_added_ch75": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch75": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-75"),
                "active_ingredients": ch75_unit["drugs_extracted"],
                "interactions": ch75_unit["interactions_count"],
                "patient_context_rules": ch75_unit["context_rules_count"],
                "adverse_reactions": ch75_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch75_unit["alternatives_count"],
            },
        },
        "action_label_classification_1431": {
            "decision_ref": "#1431 (Eduardo 29/12/2026)",
            "schema_mapping_note": (
                "El esquema SQL actual conserva severity_tier sin crear nuevas columnas en este PR; "
                "cada interacción nueva lleva su etiqueta de acción médica (#1431) + condición en la "
                "misma línea al inicio de action_now y mapeo determinista documentado: "
                "NO DAR -> contraindicated; EVITAR -> major_action_required (o moderate_monitor en "
                "intolerancia tópica local); NO SIRVE -> major_action_required (nunca contraindicated); "
                "AJUSTAR DOSIS -> major_action_required; SEPARAR HORARIOS -> major_action_required "
                "(o moderate_monitor en incompatibilidad cosmética); VIGILAR -> moderate_monitor."
            ),
            "counts_by_action_label": action_label_counts,
            "interactions": INTERACTION_ACTION_REGISTRY,
        },
        "dosing_breakdown_new_56": {
            "goodman_14e_numeric": [
                {
                    "drug_id": d["id"],
                    "inn_es": d["inn_es"],
                    "source_pages": d["source_pages"],
                }
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_label_for_goodman_null": FDA_SOURCES_CH75,
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH75,
        },
        "excluded_or_cross_chapter_compounds": {
            "already_loaded_in_other_chapters_reused": [
                "DRG-METOTREXATO, DRG-CICLOFOSFAMIDA -> CH-70 (preservados sin modificar; se añaden interacciones/reglas/RAM dermatológicas de CH-75 sin duplicar pares previos)",
                "DRG-BETAMETASONA, DRG-HIDROCORTISONA, DRG-TRIAMCINOLONA, DRG-PREDNISONA, DRG-METILPREDNISOLONA, DRG-DEXAMETASONA -> CH-50",
                "DRG-FLUTICASONA, DRG-MOMETASONA, DRG-DUPILUMAB, DRG-ROFLUMILAST -> CH-44",
                "DRG-CICLOSPORINA, DRG-TACROLIMUS, DRG-AZATIOPRINA, DRG-EVEROLIMUS, DRG-SIROLIMUS -> CH-39",
                "DRG-ACIDO-SALICILICO, DRG-PROBENECID -> CH-42; DRG-UREA, DRG-ESPIRONOLACTONA, DRG-ACETAZOLAMIDA -> CH-29",
                "DRG-MUPIROCINA, DRG-RETAPAMULINA, DRG-DOXICICLINA, DRG-MINOCICLINA, DRG-TETRACICLINA, DRG-CLINDAMICINA, DRG-ERITROMICINA, DRG-CLARITROMICINA -> CH-60",
                "DRG-BACITRACINA -> CH-58; DRG-NEOMICINA, DRG-GENTAMICINA, DRG-POLIMIXINA-B -> CH-59",
                "DRG-SULFACETAMIDA, DRG-SULFADIAZINA, DRG-COTRIMOXAZOL, DRG-METRONIDAZOL, DRG-TRIMETOPRIMA -> CH-57",
                "DRG-TERBINAFINA, DRG-ITRACONAZOL, DRG-FLUCONAZOL, DRG-KETOCONAZOL, DRG-NISTATINA -> CH-61",
                "DRG-ACICLOVIR, DRG-VALACICLOVIR -> CH-62; DRG-IVERMECTINA -> CH-68; DRG-RIFAMPICINA -> CH-65",
                "DRG-FINASTERIDA -> CH-49; DRG-ACIDO-TRANEXAMICO, DRG-WARFARINA -> CH-36; DRG-BRIMONIDINA, DRG-OXIMETAZOLINA, DRG-PROPRANOLOL, DRG-TIMOLOL -> CH-14",
                "DRG-DOXEPINA -> CH-18; DRG-DIFENHIDRAMINA, DRG-HIDROXIZINA -> CH-43; DRG-CIMETIDINA -> CH-53; DRG-ETANOL -> CH-27",
                "DRG-FLUOCINOLONA, DRG-BIMATOPROST, DRG-VERTEPORFINA -> CH-74 (reutilizados sin modificar)",
            ],
            "other_primary_chapters_pending": [
                "CH-39 (Inmunodepresores/biológicos): Etanercept, Adalimumab, Infliximab, Certolizumab pegol, Golimumab, Ustekinumab, Brodalumab, Ixekizumab, Secukinumab, Guselkumab, Risankizumab, Tildrakizumab, Abrocitinib, Baricitinib, Upadacitinib, Ruxolitinib, Tofacitinib, Micofenolato mofetilo, Talidomida",
                "CH-32 (HTA): Minoxidilo; CH-49 (Andrógenos): Dutasterida",
                "CH-65 (TB/lepra): Dapsona; CH-66 (Paludismo): Cloroquina, Hidroxicloroquina, Quinacrina; CH-12 (Anticolinesterásicos): Malatión",
                "CH-61 (Antimicóticos): Ciclopirox, Efinaconazol, Tavaborol, Butenafina, Naftifina, Econazol, Luliconazol, Oxiconazol, Sertaconazol, Sulconazol, Tolnaftato, Griseofulvina",
                "CH-62 (Antivirales): Penciclovir, Docosanol, Cidofovir, Famciclovir",
                "CH-70/71/72 (Oncología): 5-Fluorouracilo, Mecloretamina, Carmustina, Vinblastina, Bleomicina, Doxorrubicina, Vismodegib, Sonidegib, Cemiplimab, Pembrolizumab, Vorinostat, Romidepsina, Alemtuzumab, Mogamulizumab, Denileucina diftitox, inhibidores BRAF/MEK/CTLA-4/PD-1, Talimogén laherparepvec",
                "CH-40 (Inmunoglobulinas/vacunas): Inmunoglobulina intravenosa (IVIG)",
            ],
            "excluded_non_monograph_or_cosmetic_or_investigational": [
                "Filtros solares cosméticos/OTC de Cuadro 75-7 (óxido de zinc, dióxido de titanio, avobenzona, oxibenzona, octocrileno, PABA, etc., pp. 2778-2780)",
                "Queratolíticos cosméticos/excipientes y suplementos sin monografía sistémica: α-hidroxiácidos (glicólico, láctico), propilenglicol, azufre precipitado, caroteno β, alquitrán de carbón (mezcla >10.000 compuestos), calamina/mentol/alcanfor",
                "Compuesto preclínico/experimental en cicatrización sin aprobación clínica: VS-6062 (inhibidor de FAK, p. 2808)",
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
    (CHAPTERS_DIR / "CH-75.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-75 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers; covered_ids={len(covered_ids)}), "
        f"{cov['interactions_count']} interactions, {cov['patient_context_rules_count']} ctx, "
        f"{cov['adverse_reactions_count']} adr, {cov['therapeutic_alternatives_count']} alt. "
        f"Action labels: {action_label_counts}. Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
