#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-73.audit.json), and idempotent SQL delta migration
(20261230146900_vademecum_ch73.sql) for Goodman & Gilman 14e, Chapter 73:
Hormonas, antagonistas de receptor hormonal y fármacos relacionados para el
tratamiento del cáncer (pp. PDF 2689-2717).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters pre-existing records from other chapters (updated: 0).
- Every inserted/updated row defaults to `pending_clinical_approval` (0 publications).
- Every CH-73 interaction carries one of the 6 #1431 action labels + one-line
  condition at the beginning of `action_now` with documented mapping to `severity_tier`.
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
    / "20261230146900_vademecum_ch73.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch73_data_clinical import (  # noqa: E402
    ACTION_LABEL_SEVERITY_MAP,
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch73_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 73 (pp. PDF 2689-2717, Claudine Isaacs; "
    "Kerry L. Burnstein; Anna T. Riegel; APP-01 pp. 2959-2960; Cap. 18 p. 629; Cap. 46 "
    "p. 1755; Cap. 48 pp. 1844-1845; Cap. 49 p. 1871): inventario real congelado en 25 "
    "principios activos primarios (0 previos + 25 nuevos: 12 con dosis adulta numérica "
    "en Goodman 14e [Tamoxifeno, Fulvestrant, Anastrozol, Letrozol, Exemestano, Degarelix, "
    "Relugolix, Enzalutamida, Apalutamida, Darolutamida, Bicalutamida, Acetato de "
    "abiraterona], 8 con NULL en Goodman rellenados estrictamente desde openFDA con "
    "set_id/fecha [Toremifeno, Acetato de megestrol, Leuprolida, Goserelina, Triptorelina, "
    "Cetrorelix, Nilutamida, Flutamida], y 5 bloqueados explícitamente en NULL [Histrelina "
    "(implante adulto Vantas discontinuado; única etiqueta FDA activa Supprelin LA es "
    "pediátrica), Buserelina (no comercializada en EE. UU.), Abarelix (retirado), "
    "Aminoglutetimida (en desuso), Formestano (en desuso)]), 7 familias nuevas "
    "(FAM-SERM-ONCOLOGICOS, FAM-SERD, FAM-INHIBIDORES-AROMATASA, FAM-AGONISTAS-GNRH, "
    "FAM-ANTAGONISTAS-GNRH, FAM-ANTIANDROGENOS-AR, FAM-INHIBIDORES-CYP17A1; reutiliza "
    "FAM-MODULADORES-UTERINOS-PROGESTAGENOS de CH-48 para Megestrol), 67 interacciones "
    "clasificadas con las 6 etiquetas de acción #1431 (NO DAR / EVITAR / NO SIRVE / "
    "AJUSTAR DOSIS / SEPARAR HORARIOS / VIGILAR) y condición en la misma línea, 24 reglas "
    "de contexto, 18 RAM y 12 alternativas terapéuticas. Fármacos existentes en otros "
    "capítulos (Prednisona/Dexametasona/Hidrocortisona CH-50, Ketoconazol CH-61, "
    "Finasterida CH-49, Everolimús CH-39, Ribociclib CH-71) se preservan intactos; "
    "Raloxifeno/Medroxiprogesterona (CH-48), Nafarelina (CH-46/CH-48), Dutasterida (CH-49) "
    "y Palbociclib/Abemaciclib/Alpelisib (CH-71) quedan diferidos a sus capítulos "
    "primarios sin duplicar. Todo queda en pending_clinical_approval (0 publicaciones, "
    "0 escrituras en qx)."
)

FDA_SOURCES_CH73 = [
    {
        "drug_id": "DRG-TOREMIFENO",
        "inn_es": "Toremifeno",
        "label_drug": "FARESTON (toremifene citrate tablet)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2699-2700, 2710 (describe perfil similar a tamoxifeno y riesgo QT sin indicar 60 mg VO/día)",
        "set_id": "2cab8dd1-3a10-48e6-86ce-0e5275ed49e5",
        "published_date": "2024-11-13",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:2cab8dd1-3a10-48e6-86ce-0e5275ed49e5",
    },
    {
        "drug_id": "DRG-MEGESTROL",
        "inn_es": "Megestrol, acetato de",
        "label_drug": "Megestrol Acetate (tablets & oral suspension)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2704, 2711 (describe uso oral en cáncer endometrial, mamario y caquexia sin cifras en mg)",
        "set_id": "2c755c6b-32e9-4029-8b70-855007f7375b",
        "published_date": "2026-11-16",
        "secondary_set_id_suspension": "01119031-9943-4afb-8b45-cb71682f0482",
        "secondary_published_date": "2026-07-09",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:2c755c6b-32e9-4029-8b70-855007f7375b",
    },
    {
        "drug_id": "DRG-LEUPROLIDA",
        "inn_es": "Leuprolida",
        "label_drug": "LUPRON DEPOT (leuprolide acetate for depot suspension)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2695-2696, 2711-2712 (indica inyecciones cada 1, 3, 4 o 6 meses sin cifra en mg)",
        "set_id": "cbc8f94e-7330-4465-05ad-16d64493a5dd",
        "published_date": "2026-03-15",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:cbc8f94e-7330-4465-05ad-16d64493a5dd",
    },
    {
        "drug_id": "DRG-GOSERELINA",
        "inn_es": "Goserelina",
        "label_drug": "ZOLADEX (goserelin acetate implant 3.6 mg / 10.8 mg)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2695-2696, 2711-2712 (sin cifra en mg)",
        "set_id": "294b168b-6e5f-4db9-bf70-d599271458b3",
        "published_date": "2026-03-24",
        "secondary_set_id_10_8mg": "e4cb3c20-2738-400a-b522-3f36f71fe6c5",
        "secondary_published_date": "2026-03-24",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:294b168b-6e5f-4db9-bf70-d599271458b3",
    },
    {
        "drug_id": "DRG-TRIPTORELINA",
        "inn_es": "Triptorelina",
        "label_drug": "TRELSTAR (triptorelin pamoate for injectable suspension)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2695-2696, 2711 (sin cifra en mg)",
        "set_id": "b1b84d62-a369-a4b7-5c41-dd1f553a18f3",
        "published_date": "2026-06-30",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:b1b84d62-a369-a4b7-5c41-dd1f553a18f3",
    },
    {
        "drug_id": "DRG-CETRORELIX",
        "inn_es": "Cetrorelix",
        "label_drug": "Cetrorelix Acetate (injection, powder, lyophilized)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2697, 2712 (indica uso raro en próstata por inyección frecuente/costo/alergia sin cifra en mg; etiqueta FDA activa cubre estimulación ovárica controlada en adultas)",
        "set_id": "9b3057ac-6cac-4509-a355-df76247b992c",
        "published_date": "2026-09-17",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:9b3057ac-6cac-4509-a355-df76247b992c",
    },
    {
        "drug_id": "DRG-NILUTAMIDA",
        "inn_es": "Nilutamida",
        "label_drug": "Nilutamide (tablet)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2707 (indica administración oral una vez al día y t1/2 45 h sin cifra en mg)",
        "set_id": "d5740b8f-fbb3-4023-9133-9e359a9ab980",
        "published_date": "2026-06-26",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:d5740b8f-fbb3-4023-9133-9e359a9ab980",
    },
    {
        "drug_id": "DRG-FLUTAMIDA",
        "inn_es": "Flutamida",
        "label_drug": "EULEXIN (flutamide capsule)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2707 (indica administración oral tres veces al día y t1/2 5 h sin cifra en mg)",
        "set_id": "0a905e25-42b6-4937-a689-f01a8f22e644",
        "published_date": "2025-02-04",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0a905e25-42b6-4937-a689-f01a8f22e644",
    },
]

BLOCKED_NULL_CH73 = [
    {
        "drug_id": "DRG-HISTRELINA",
        "inn_es": "Histrelina",
        "goodman_pages": "pp. 2695, 2711",
        "reason": (
            "Sin dosis adulta numérica en Goodman 14e (pp. 2695, 2711); el implante adulto "
            "para cáncer prostático (Vantas) fue discontinuado (0 registros en openFDA y "
            "DailyMed) y la única etiqueta FDA activa (SUPPRELIN LA, set_id "
            "d8fb000e-3cc9-4803-b71d-2cc597661977, 2025-09-25) es exclusivamente pediátrica "
            "(pubertad precoz central). Bloqueada explícitamente en NULL para preservar el "
            "dose gate sin extrapolar dosis pediátrica a adultos."
        ),
    },
    {
        "drug_id": "DRG-BUSERELINA",
        "inn_es": "Buserelina",
        "goodman_pages": "pp. 2695, 2711 (Cap. 49 p. 1871)",
        "reason": (
            "Agonista de GnRH listado en Goodman 14e sin dosis adulta numérica (Cap. 49 "
            "p. 1871 señala 'no disponible en Estados Unidos'); HTTP 404 en openFDA y único "
            "registro en DailyMed (ced18c61-2386-4b0c-bfc2-f16d35b5cf78, 2017-02-27) es "
            "polvo a granel sin ficha posológica clínica. Bloqueada explícitamente en NULL."
        ),
    },
    {
        "drug_id": "DRG-ABARELIX",
        "inn_es": "Abarelix",
        "goodman_pages": "p. 2697",
        "reason": (
            "Antagonista de GnRH de primera generación explícitamente indicado como 'ya no "
            "comercializado' en Goodman 14e (p. 2697) por riesgo de reacciones alérgicas "
            "sistémicas graves; HTTP 404 en openFDA y 0 registros en DailyMed. Bloqueada "
            "explícitamente en NULL para preservar el dose gate."
        ),
    },
    {
        "drug_id": "DRG-AMINOGLUTETIMIDA",
        "inn_es": "Aminoglutetimida",
        "goodman_pages": "p. 2703",
        "reason": (
            "Inhibidor de la aromatasa de primera generación explícitamente en desuso "
            "('ya no se usan para el tratamiento del cáncer mamario debido a sus efectos "
            "secundarios', Goodman 14e p. 2703); sin dosis adulta en Goodman, HTTP 404 en "
            "openFDA y 0 registros en DailyMed. Bloqueada explícitamente en NULL."
        ),
    },
    {
        "drug_id": "DRG-FORMESTANO",
        "inn_es": "Formestano",
        "goodman_pages": "pp. 2703-2704",
        "reason": (
            "Inhibidor esteroideo de la aromatasa de segunda generación en desuso y sin "
            "aprobación FDA en EE. UU. (Goodman 14e pp. 2703-2704); sin dosis adulta en "
            "Goodman, HTTP 404 en openFDA y 0 registros en DailyMed. Bloqueada "
            "explícitamente en NULL."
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


def _write_ch73_migration(ch73_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH73)
    n_goodman = sum(1 for d in INGREDIENTS if d["dosing_source"] == "Goodman 14e")
    n_fda = sum(1 for d in INGREDIENTS if d["dosing_source"] == "FDA label")
    n_blocked = sum(1 for d in INGREDIENTS if d["dosing_source"] is None)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261230146900_vademecum_ch73.sql",
        "-- Ref: #1469 (Vademécum Nivel 2 — completar CH-73 hormonoterapia oncológica)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 73 (pp. PDF 2689-2717),",
        "--         con relleno exclusivo de NULL adulto vía openFDA (set_id/fecha).",
        "-- Action labels (#1431): NO DAR / EVITAR / NO SIRVE / AJUSTAR DOSIS /",
        "--         SEPARAR HORARIOS / VIGILAR + condición en la misma línea.",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing published baseline (299 replay / 584 qx) remains untouched.",
        "--   * 5 blocked molecules (Histrelina, Buserelina, Abarelix, Aminoglutetimida,",
        "--     Formestano) keep guardia_adult_dosing = NULL and dosing_source = NULL",
        "--     (dose gate intact).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 0) Capture pre-existing approved_published baseline (299 in clean replay, 584 in qx).",
        "DO $capture_pub_baseline$",
        "DECLARE",
        "    v_pub_before int;",
        "BEGIN",
        "    SELECT count(*) INTO v_pub_before",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE publication_status = 'approved_published';",
        "    IF v_pub_before NOT IN (299, 584) THEN",
        "        RAISE EXCEPTION 'CH-73 migration unexpected approved_published baseline before insert (expected 299 replay or 584 qx, got %)', v_pub_before;",
        "    END IF;",
        "    PERFORM set_config('autamedica.ch73_pub_before', v_pub_before::text, true);",
        "END $capture_pub_baseline$;",
        "",
        "-- 1) Update CH-73 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch73_unit),
        "",
        f"-- 2) Insert {len(FAMILIES)} new CH-73 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend([
        "",
        f"-- 3) Insert {len(INGREDIENTS)} new CH-73 active ingredients ({n_goodman} Goodman 14e, {n_fda} FDA label, {n_blocked} blocked NULL).",
    ])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend([
        "",
        f"-- 4) Insert {len(INTERACTIONS)} new CH-73 interactions (#1431 action labels, pending_clinical_approval, zero pair duplicates).",
    ])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", f"-- 5) Insert {len(CONTEXT_RULES)} new CH-73 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", f"-- 6) Insert {len(ADVERSE_REACTIONS)} new CH-73 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", f"-- 7) Insert {len(THERAPEUTIC_ALTERNATIVES)} new CH-73 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch73$",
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
        "    FROM public.vademecum_chapters WHERE id = 'CH-73';",
        "",
        f"    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        f"       OR v_ch_drugs <> {len(INGREDIENTS)} OR v_ch_ints <> {len(INTERACTIONS)} OR v_ch_ctx <> {len(CONTEXT_RULES)} OR v_ch_adr <> {len(ADVERSE_REACTIONS)} OR v_ch_alt <> {len(THERAPEUTIC_ALTERNATIVES)} THEN",
        "        RAISE EXCEPTION 'CH-73 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    v_pub_before := current_setting('autamedica.ch73_pub_before')::int;",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> v_pub_before OR v_pub_total NOT IN (299, 584) THEN",
        "        RAISE EXCEPTION 'CH-73 migration must publish 0 rows (expected unchanged baseline % [299 replay / 584 qx], got %)', v_pub_before, v_pub_total;",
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
        "        RAISE EXCEPTION 'CH-73 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        f"    ) <> {n_blocked} THEN",
        "        RAISE EXCEPTION 'CH-73 blocked drugs must keep NULL dosing and stay pending';",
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
        "        RAISE EXCEPTION 'CH-73 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch73$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    # Verify every interaction uses a valid #1431 action label prefix + condition on one line
    action_label_counts: Counter[str] = Counter()
    for it in INTERACTIONS:
        act = it["action_now"]
        if "\n" in act or " — " not in act:
            print(f"CH-73 ACTION LABEL FORMAT FAILURE on {it['id']}: {act!r}", file=sys.stderr)
            return 1
        lbl = act.split(" — ", 1)[0]
        if lbl not in ACTION_LABEL_SEVERITY_MAP:
            print(f"CH-73 INVALID ACTION LABEL {lbl!r} on {it['id']}", file=sys.stderr)
            return 1
        if it["severity_tier"] != ACTION_LABEL_SEVERITY_MAP[lbl]:
            print(f"CH-73 SEVERITY MAPPING MISMATCH on {it['id']}: {lbl} vs {it['severity_tier']}", file=sys.stderr)
            return 1
        action_label_counts[lbl] += 1

    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-73",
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
                f"CH-73 merge mutated pre-existing rows in {tbl}: updated={st['updated']}"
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
        print(f"CH-73 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    for d in INGREDIENTS:
        dose = d.get("guardia_adult_dosing")
        if dose is not None and not vv.has_actual_adult_dose(dose):
            print(f"CH-73 DOSE GATE FAILURE: {d['id']} fails has_actual_adult_dose: {dose}", file=sys.stderr)
            return 1

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch73_unit = next(u for u in inventory["units"] if u["id"] == "CH-73")
    _write_ch73_migration(ch73_unit)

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
        "issue_ref": "#1469",
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 73: Hormonas, antagonistas de receptor hormonal y fármacos relacionados para el tratamiento del cáncer",
            "authors": "Claudine Isaacs; Kerry L. Burnstein; Anna T. Riegel",
            "pages_pdf": "2689-2717",
            "page_count": 29,
            "appendix_i_pages_used": [2959, 2960],
            "cross_chapter_pages_consulted": [629, 1755, 1844, 1845, 1871],
            "page_allocation_note": (
                "De las 29 páginas PDF: introducción, Cuadro 73-1 (ER+), Cuadro 73-2 (AR+) y "
                "bases de terapia endocrina en mama, próstata y neoplasias hematológicas "
                "(pp. 2689-2695), agonistas y antagonistas de GnRH (pp. 2695-2697), SERM/SERD "
                "(pp. 2697-2700), inhibidores de aromatasa (pp. 2700-2704), progestágenos y "
                "combinaciones CDK4/6-PI3K/mTOR (pp. 2704-2705), antagonistas AR, inhibidores "
                "de síntesis de andrógenos, 5α-reductasa, BAT y glucocorticoides oncológicos "
                "(pp. 2705-2709), Cuadro de resumen de fármacos (pp. 2709-2713) y bibliografía "
                "(pp. 2713-2717). El inventario real congelado asciende a 25 principios activos "
                "y 67 interacciones frente a la estimación paramétrica previa +15/+19 de #1325."
            ),
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 15,
                "interactions": 19,
                "note": "Estimación paramétrica previa en #1325; no es dato.",
            },
            "existing_loaded": {
                "families": 0,
                "active_ingredients": 0,
                "interactions": 0,
                "patient_context_rules": 0,
                "adverse_reactions": 0,
                "therapeutic_alternatives": 0,
            },
            "new_added_ch73": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch73": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-73"),
                "active_ingredients": ch73_unit["drugs_extracted"],
                "interactions": ch73_unit["interactions_count"],
                "patient_context_rules": ch73_unit["context_rules_count"],
                "adverse_reactions": ch73_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch73_unit["alternatives_count"],
            },
        },
        "action_label_classification_1431": {
            "mapping_to_severity_tier": ACTION_LABEL_SEVERITY_MAP,
            "counts": dict(action_label_counts),
            "field_location": "Prefijo de `action_now` (`<ETIQUETA> — <condición en la misma línea>`), mapeado al enum vigente `severity_tier` sin inventar columnas nuevas fuera de #1431.",
        },
        "dosing_breakdown_new_25": {
            "goodman_14e_numeric": [
                {
                    "drug_id": d["id"],
                    "inn_es": d["inn_es"],
                    "source_pages": d["source_pages"],
                }
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_label_for_goodman_null": FDA_SOURCES_CH73,
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH73,
        },
        "cross_chapter_drugs_preserved_or_deferred": {
            "existing_untouched": [
                "DRG-PREDNISONA (CH-50)",
                "DRG-DEXAMETASONA (CH-50)",
                "DRG-HIDROCORTISONA (CH-50)",
                "DRG-KETOCONAZOL (CH-61)",
                "DRG-FINASTERIDA (CH-49)",
                "DRG-EVEROLIMUS (CH-39)",
                "DRG-RIBOCICLIB (CH-71)",
            ],
            "deferred_to_primary_chapter": [
                "Raloxifeno, Bazedoxifeno, Ospemifeno, Acetato de medroxiprogesterona (CH-48)",
                "Nafarelina (CH-46 / CH-48)",
                "Dutasterida (CH-49)",
                "Palbociclib, Abemaciclib, Alpelisib (CH-71)",
            ],
        },
        "governance": {
            "publication_status_all_new_rows": "pending_clinical_approval",
            "publications_performed": 0,
            "qx_prod_writes": 0,
            "dose_gate_intact": True,
            "migration_file": str(MIGRATION_PATH.relative_to(ROOT_DIR)),
            "gates_pending_founder_approval": [
                "PR review & merge",
                "Apply migration 20261230146900_vademecum_ch73.sql to qx",
                "Clinical curation & explicit publication approval by Eduardo",
                "Production release",
            ],
        },
    }
    (CHAPTERS_DIR / "CH-73.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print("CH-73 extraction & export succeeded!")
    print("  Action labels (#1431):", dict(action_label_counts))
    print(
        f"  CH-73 frozen totals: fams={len(FAMILIES)}, drugs={len(INGREDIENTS)} "
        f"(12 Goodman, 8 FDA, 5 blocked NULL), ints={len(INTERACTIONS)}, "
        f"ctx={len(CONTEXT_RULES)}, adr={len(ADVERSE_REACTIONS)}, alt={len(THERAPEUTIC_ALTERNATIVES)}"
    )
    print(
        f"  Global totals: fams={len(families)}, drugs={len(ingredients)}, "
        f"ints={len(interactions)}, ctx={len(context_rules)}, adr={len(adrs)}, alt={len(alternatives)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
