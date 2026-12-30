#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-76.audit.json), and idempotent SQL delta migration
(20261230147300_vademecum_ch76.sql) for Goodman & Gilman 14e, Chapter 76:
Toxicología ambiental (pp. PDF 2822-2880).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters pre-existing CH-76 record DRG-N-ACETILCISTEINA (published in PR1)
  or any record from other chapters (`updated: 0`).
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
    / "20261230147300_vademecum_ch76.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch76_data_clinical import (  # noqa: E402
    ACTION_LABEL_SEVERITY_MAP,
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch76_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 76 (Toxicología ambiental, pp. PDF 2822-2880, "
    "Allison K. Ehrlich; Cuadro de resumen de fármacos pp. 2873-2875; referencias cruzadas "
    "Cap. 9 pp. 297-299 y Cap. 45 p. 1701): inventario real congelado en 13 principios "
    "activos primarios (1 previo sin modificar publicado: DRG-N-ACETILCISTEINA; + 12 nuevos: "
    "3 con dosis adulta numérica en Goodman 14e [Penicilamina, Trientina, Deferoxamina], "
    "3 con NULL en Goodman rellenados estrictamente desde openFDA con set_id/fecha "
    "[Edetato de calcio disódico (CaNa2EDTA), Deferasirox, Deferiprona], 1 con NULL en "
    "Goodman y HTTP 404 en openFDA rellenado estrictamente desde DailyMed SPL con set_id/fecha "
    "[Dimercaprol (BAL in Oil)], y 5 bloqueados explícitamente en NULL preservando el dose gate "
    "[Succímero (Chemet solo pediátrico ≥1 año; off-label adulto sin pauta aprobada), DMPS "
    "(aprobado en Alemania/compounding, 404 FDA/0 DailyMed), Edetato disódico Na2EDTA "
    "(retirado/alerta de tetania hipocalcémica), N-acetilpenicilamina (experimental, 404 FDA), "
    "Oltipraz (fase II quimioprevención sin aprobación clínica)]), 3 familias nuevas "
    "(FAM-QUELANTES-METALES-PESADOS, FAM-QUELANTES-COBRE, FAM-QUELANTES-HIERRO), 34 "
    "interacciones clasificadas con las seis etiquetas de acción médica (#1431: 5 NO DAR, "
    "11 EVITAR, 4 NO SIRVE, 4 AJUSTAR DOSIS, 4 SEPARAR HORARIOS, 6 VIGILAR; condición en la "
    "misma línea y mapeo documentado a severity_tier), 18 reglas de contexto paciente, "
    "16 RAM y 10 alternativas terapéuticas justificadas. Los contaminantes ambientales no "
    "terapéuticos (plomo, mercurio, arsénico, cadmio, cromo, aflatoxina B1, DDT/DDE, ftalatos, "
    "BPA, TCDD, PFAS, PM2.5) y anticolinesterásicos/pralidoxima (Cap. 12) quedan documentados "
    "sin mezclar capítulos. Todo lo nuevo queda en pending_clinical_approval (0 publicaciones, "
    "0 escrituras en qx)."
)

FDA_DAILYMED_SOURCES_CH76 = [
    {
        "drug_id": "DRG-EDETATO-CALCIO-DISODICO",
        "inn_es": "Edetato de calcio disódico (CaNa2EDTA)",
        "dosing_source": "FDA label",
        "label_drug": "Edetate Calcium Disodium Injection (Rising Pharma Holdings)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": (
            "pp. 2857-2859, 2874 (describe ADME, t1/2 20-60 min, dilución en dextrosa 5% o "
            "NaCl 0.9% y nefrotoxicidad; cita <15 mg/min solo como límite de seguridad para "
            "Na2EDTA sin calcio, sin pauta numérica adulta de CaNa2EDTA)"
        ),
        "set_id": "710a2c8c-3620-4f6f-b8fc-fb19ab9e9f22",
        "published_date": "2025-02-13",
        "dailymed_published_date": "2025-03-03",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:710a2c8c-3620-4f6f-b8fc-fb19ab9e9f22",
    },
    {
        "drug_id": "DRG-DIMERCAPROL",
        "inn_es": "Dimercaprol (BAL)",
        "dosing_source": "DailyMed",
        "label_drug": "BAL in Oil (Dimercaprol Injection, USP 100 mg/mL — Akorn)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": (
            "pp. 2859-2860, 2874 (describe solución 100 mg/mL en aceite de cacahuate IM y "
            "cita 5 mg/kg solo como referencia de incidencia de efectos adversos del 50%, sin "
            "esquema terapéutico completo por intoxicación; HTTP 404 en openFDA)"
        ),
        "set_id": "bee9a137-160f-47e8-a551-ca461ae4f51e",
        "published_date": "2022-07-04",
        "dailymed_published_date": "2022-07-04",
        "source_url": "https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/bee9a137-160f-47e8-a551-ca461ae4f51e.xml",
    },
    {
        "drug_id": "DRG-DEFERASIROX",
        "inn_es": "Deferasirox",
        "dosing_source": "FDA label",
        "label_drug": "JADENU (tablets/granules) & EXJADE (tablets for oral suspension)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": (
            "pp. 2862, 2874; Cap. 45 p. 1701 (describe quelante oral aprobado por FDA para "
            "sobrecarga transfusional y NTDT y alertas renales/hepáticas/GI sin cifra posológica)"
        ),
        "set_id": "fee89140-fff1-4443-9f42-24ac004fcda1",
        "secondary_set_id": "3495a70c-870c-4968-940e-8baea152cf85",
        "published_date": "2026-12-17",
        "dailymed_published_date": "2026-12-21",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:fee89140-fff1-4443-9f42-24ac004fcda1",
    },
    {
        "drug_id": "DRG-DEFERIPRONA",
        "inn_es": "Deferiprona",
        "dosing_source": "FDA label",
        "label_drug": "FERRIPROX (deferiprone tablets, 1000 mg BID & TID)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": (
            "pp. 2862, 2875; Cap. 45 p. 1701 (describe quelante oral para sobrecarga "
            "transfusional y alerta FDA de agranulocitosis/neutropenia sin cifra posológica)"
        ),
        "set_id": "946718ff-df43-1baa-74d1-e5bcfbe8ad86",
        "published_date": "2026-01-28",
        "dailymed_published_date": "2026-01-30",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:946718ff-df43-1baa-74d1-e5bcfbe8ad86",
    },
]

BLOCKED_NULL_CH76 = [
    {
        "drug_id": "DRG-SUCCIMERO",
        "inn_es": "Succímero (DMSA)",
        "goodman_pages": "pp. 2860, 2874; Cap. 9 p. 299",
        "reason": (
            "Sin dosis adulta numérica en Goodman 14e, donde se indica explícitamente que "
            "está aprobado en EE. UU. solo para niños con BLL >45 mcg/dL y que su uso en "
            "adultos es off-label sin estudios clínicos extensos (pp. 2860, 2874). En openFDA, "
            "CHEMET (set_id 62035612-9505-3a3f-1ac8-e2dbd711d24e, eff. 2025-07-10) aprueba "
            "únicamente indicación y tabla posológica pediátrica (≥1 año) en Sección 2 (y "
            "NephroScan ddd90c4a-5792-49c9-837f-710d1a604742 es un radiofármaco diagnóstico "
            "Tc-99m, no un quelante oral). Bloqueado explícitamente en NULL para preservar el "
            "dose gate adulto."
        ),
    },
    {
        "drug_id": "DRG-DMPS",
        "inn_es": "Sulfonato sódico de 2,3-dimercaptopropano (DMPS)",
        "goodman_pages": "pp. 2823, 2860",
        "reason": (
            "Aprobado en Alemania y disponible solo por formulación magistral especializada "
            "en EE. UU. (Goodman 14e p. 2860), sin dosis adulta numérica en Goodman; HTTP 404 "
            "en openFDA y 0 registros en DailyMed. Bloqueado explícitamente en NULL."
        ),
    },
    {
        "drug_id": "DRG-EDETATO-DISODICO",
        "inn_es": "Edetato disódico (Na2EDTA)",
        "goodman_pages": "pp. 2857-2859",
        "reason": (
            "Sal de EDTA carente de calcio citada en Goodman 14e p. 2859 únicamente para "
            "advertir riesgo de tetania hipocalcémica letal (límite de seguridad <15 mg/min) "
            "y diferenciarla de CaNa2EDTA; retirada del mercado estadounidense por hipocalcemia "
            "mortal (HTTP 404 en openFDA; solo polvo químico sin etiqueta clínica en DailyMed). "
            "Bloqueada explícitamente en NULL."
        ),
    },
    {
        "drug_id": "DRG-N-ACETILPENICILAMINA",
        "inn_es": "N-acetilpenicilamina",
        "goodman_pages": "p. 2861",
        "reason": (
            "Derivado acetilado citado en Goodman 14e p. 2861 sin dosis numérica ni "
            "comercialización clínica; HTTP 404 en openFDA y 0 registros en DailyMed. "
            "Bloqueado explícitamente en NULL."
        ),
    },
    {
        "drug_id": "DRG-OLTIPRAZ",
        "inn_es": "Oltipraz",
        "goodman_pages": "Cuadro 76-2 p. 2831; pp. 2830, 2833-2834",
        "reason": (
            "Quimioprotector sintético evaluado en ensayos fase II frente a aflatoxina B1 "
            "(500 mg/semana en protocolo experimental de biomarcadores), sin aprobación clínica "
            "vigente (Goodman 14e p. 2830: no existen fármacos aprobados para quimioprevención "
            "de carcinogénesis ambiental); HTTP 404 en openFDA y 0 registros en DailyMed. "
            "Bloqueado explícitamente en NULL."
        ),
    },
]


def _load(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def _extract_action_label(action_now: str) -> str:
    prefix = action_now.split(" — ", 1)[0].strip()
    if prefix not in ACTION_LABEL_SEVERITY_MAP:
        raise ValueError(f"Interaction action_now missing valid #1431 prefix: {action_now!r}")
    return prefix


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


def _write_ch76_migration(ch76_unit: dict) -> None:
    new_drug_sql_list = ", ".join(vv.sql_str(d["id"]) for d in INGREDIENTS)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH76)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261230147300_vademecum_ch76.sql",
        "-- Ref: #1473 (Vademécum Nivel 2 — completar CH-76 toxicología ambiental)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 76 (pp. 2822-2880),",
        "--         con relleno exclusivo de NULL adulto vía openFDA/DailyMed (setid/fecha).",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing published baseline (299 clean replay /",
        "--     >= 299 qx, incl. DRG-N-ACETILCISTEINA) remains untouched.",
        "--   * 5 blocked molecules (Succímero, DMPS, Edetato disódico, N-acetilpenicilamina,",
        "--     Oltipraz) keep guardia_adult_dosing = NULL and dosing_source = NULL (dose gate).",
        "--   * All 34 new interactions carry the 6 medical action labels (#1431) in action_now.",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 0) Capture pre-existing approved_published baseline (299 in clean CI replay; real qx baseline >= 299).",
        "DO $capture_pub_baseline$",
        "DECLARE",
        "    v_pub_before int;",
        "BEGIN",
        "    SELECT count(*) INTO v_pub_before",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE publication_status = 'approved_published';",
        "    IF v_pub_before < 299 THEN",
        "        RAISE EXCEPTION 'CH-76 migration unexpected approved_published baseline before insert (expected >= 299, got %)', v_pub_before;",
        "    END IF;",
        "    PERFORM set_config('autamedica.ch76_pub_before', v_pub_before::text, true);",
        "END $capture_pub_baseline$;",
        "",
        "-- 1) Update CH-76 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch76_unit),
        "",
        "-- 2) Insert 3 new CH-76 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend(["", "-- 3) Insert 12 new CH-76 active ingredients (3 Goodman 14e, 3 FDA label, 1 DailyMed, 5 blocked NULL)."])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend(["", "-- 4) Insert 34 new CH-76 interactions (pending_clinical_approval, 6 #1431 action labels)."])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", "-- 5) Insert 18 new CH-76 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", "-- 6) Insert 16 new CH-76 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", "-- 7) Insert 10 new CH-76 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch76$",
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
        "    v_new_dailymed int;",
        "    v_new_blocked int;",
        "    v_prev_nac int;",
        "    v_new_fams_pend int;",
        "    v_new_ints_pend int;",
        "    v_new_ctx_pend int;",
        "    v_new_adr_pend int;",
        "    v_new_alt_pend int;",
        "BEGIN",
        "    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count",
        "    INTO v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt",
        "    FROM public.vademecum_chapters WHERE id = 'CH-76';",
        "",
        "    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        "       OR v_ch_drugs <> 13 OR v_ch_ints <> 34 OR v_ch_ctx <> 18 OR v_ch_adr <> 16 OR v_ch_alt <> 10 THEN",
        "        RAISE EXCEPTION 'CH-76 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    v_pub_before := current_setting('autamedica.ch76_pub_before')::int;",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> v_pub_before THEN",
        "        RAISE EXCEPTION 'CH-76 migration must publish 0 rows (expected unchanged baseline %, got %)', v_pub_before, v_pub_total;",
        "    END IF;",
        "",
        "    SELECT",
        "        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),",
        "        count(*) FILTER (WHERE dosing_source = 'Goodman 14e'),",
        "        count(*) FILTER (WHERE dosing_source = 'FDA label'),",
        "        count(*) FILTER (WHERE dosing_source = 'DailyMed'),",
        "        count(*) FILTER (WHERE guardia_adult_dosing IS NULL AND dosing_source IS NULL)",
        "    INTO v_new_pend, v_new_goodman, v_new_fda, v_new_dailymed, v_new_blocked",
        "    FROM public.vademecum_active_ingredients",
        f"    WHERE id IN ({new_drug_sql_list});",
        "",
        "    IF v_new_pend <> 12 OR v_new_goodman <> 3 OR v_new_fda <> 3 OR v_new_dailymed <> 1 OR v_new_blocked <> 5 THEN",
        "        RAISE EXCEPTION 'CH-76 new ingredients invariant failed: pend=%, goodman=%, fda=%, dailymed=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_dailymed, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        "    ) <> 5 THEN",
        "        RAISE EXCEPTION 'CH-76 blocked drugs must keep NULL dosing and stay pending';",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_prev_nac",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE id = 'DRG-N-ACETILCISTEINA'",
        "      AND primary_chapter_id = 'CH-76'",
        "      AND publication_status = 'approved_published'",
        "      AND dosing_source = 'FDA label'",
        "      AND NULLIF(pg_catalog.btrim(guardia_adult_dosing), '') IS NOT NULL;",
        "",
        "    IF v_prev_nac <> 1 THEN",
        "        RAISE EXCEPTION 'CH-76 pre-existing published DRG-N-ACETILCISTEINA must remain intact (got %)', v_prev_nac;",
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
        "    IF v_new_fams_pend <> 3 OR v_new_ints_pend <> 34 OR v_new_ctx_pend <> 18 OR v_new_adr_pend <> 16 OR v_new_alt_pend <> 10 THEN",
        "        RAISE EXCEPTION 'CH-76 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch76$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    # Verify all 34 interactions carry valid #1431 action labels & mapped severity_tier
    label_counts = Counter()
    action_label_rows = []
    for it in INTERACTIONS:
        lbl = _extract_action_label(it["action_now"])
        expected_sev = ACTION_LABEL_SEVERITY_MAP[lbl]
        if it["severity_tier"] != expected_sev:
            raise RuntimeError(
                f"CH-76 action label severity mismatch on {it['id']}: {lbl} -> {it['severity_tier']} != {expected_sev}"
            )
        label_counts[lbl] += 1
        action_label_rows.append({
            "interaction_id": it["id"],
            "action_label": lbl,
            "severity_tier": it["severity_tier"],
            "action_now": it["action_now"],
            "source_pages": it["source_pages"],
        })

    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-76",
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
                f"CH-76 merge mutated pre-existing rows in {tbl}: updated={st['updated']}"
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
        print(f"CH-76 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Strict dose gate check on every non-NULL new drug
    for d in INGREDIENTS:
        dose = d.get("guardia_adult_dosing")
        if dose is not None and not vv.has_actual_adult_dose(dose):
            print(f"CH-76 DOSE GATE FAILURE: {d['id']} fails has_actual_adult_dose: {dose}", file=sys.stderr)
            return 1

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch76_unit = next(u for u in inventory["units"] if u["id"] == "CH-76")
    _write_ch76_migration(ch76_unit)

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
        "issue_ref": "#1473",
        "action_classification_ref": "#1431",
        "action_label_severity_mapping": ACTION_LABEL_SEVERITY_MAP,
        "action_label_counts": dict(label_counts),
        "action_label_interactions": action_label_rows,
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 76: Toxicología ambiental",
            "authors": "Allison K. Ehrlich",
            "pages_pdf": "2822-2880",
            "page_count": 59,
            "appendix_i_pages_used": [],
            "cross_chapter_pages_consulted": [297, 298, 299, 1700, 1701],
            "page_allocation_note": (
                "De las 59 páginas PDF de CH-76, 6 págs cubren introducción, abreviaturas, "
                "epidemiología ambiental, biomarcadores y valoración de riesgos (pp. 2822-2827), "
                "8 págs carcinogénesis, quimioprevención experimental y aflatoxina B1 (pp. 2827-2834; "
                "p. 2830 explicita que no hay fármacos aprobados para quimioprevención ambiental), "
                "2 págs contaminación de aire/agua EPA (pp. 2834-2835), 21 págs toxicología "
                "ambiental y ocupacional de metales (pp. 2835-2855: Pb, Hg, As/AsH3, Cd, Cr, Be, Co, Ni), "
                "8 págs farmacología terapéutica de quelantes de metales (pp. 2855-2862), 12 págs "
                "perturbadores endocrinos (DDT/DDE, ftalatos, BPA), inmunotóxicos (TCDD, PM2.5, PFAS) "
                "y microbioma intestinal (pp. 2862-2873), 3 págs cuadro resumen de fármacos "
                "(exactamente 8 quelantes de metales, pp. 2873-2875) y 6 págs bibliografía (pp. 2875-2880). "
                "Por ello el inventario real congelado es de 13 principios activos (1 previo + 12 nuevos) "
                "y 34 interacciones frente a la estimación paramétrica previa +30/+39 de #1325."
            ),
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 30,
                "interactions": 39,
                "note": "Estimación paramétrica previa en #1325; no es dato.",
            },
            "existing_loaded": {
                "families": 0,
                "active_ingredients": 1,
                "interactions": 0,
                "patient_context_rules": 0,
                "adverse_reactions": 0,
                "therapeutic_alternatives": 0,
            },
            "new_added_ch76": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch76": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-76"),
                "active_ingredients": ch76_unit["drugs_extracted"],
                "interactions": ch76_unit["interactions_count"],
                "patient_context_rules": ch76_unit["context_rules_count"],
                "adverse_reactions": ch76_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch76_unit["alternatives_count"],
            },
        },
        "dosing_breakdown_new_12": {
            "goodman_14e_numeric": [
                {
                    "drug_id": d["id"],
                    "inn_es": d["inn_es"],
                    "source_pages": d["source_pages"],
                }
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_and_dailymed_for_goodman_null": FDA_DAILYMED_SOURCES_CH76,
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH76,
        },
        "existing_ch76_untouched": {
            "published_drugs_1": ["DRG-N-ACETILCISTEINA"],
            "note": "DRG-N-ACETILCISTEINA (FDA label, aprobada en PR1) preservada con updated=0.",
        },
        "excluded_or_cross_chapter_compounds": {
            "already_loaded_in_other_chapters_reused": [
                "DRG-ACIDO-ACETILSALICILICO, DRG-CELECOXIB -> CH-42 (citados en Cuadro 76-2 p. 2831)",
                "DRG-ETANOL -> CH-27 (citado en Cuadro 76-1 p. 2828 y cocarcinogénesis p. 2830)",
                "DRG-BICARBONATO-SODIO, DRG-HIDROXIDO-AL-MG -> CH-53",
                "DRG-INSULINA-NPH, DRG-REPAGLINIDA, DRG-COLESEVELAM -> CH-51",
                "DRG-TEOFILINA -> CH-44; DRG-MIDAZOLAM -> CH-22; DRG-RIFAMPICINA -> CH-65",
                "DRG-FENITOINA, DRG-FENOBARBITAL -> CH-20; DRG-RITONAVIR -> CH-64",
                "DRG-DICLOFENACO, DRG-PROBENECID, DRG-PARACETAMOL -> CH-42",
                "DRG-COLESTIRAMINA, DRG-SIMVASTATINA -> CH-37; DRG-CICLOSPORINA, DRG-TACROLIMUS -> CH-39",
                "DRG-METOTREXATO, DRG-CICLOFOSFAMIDA -> CH-70; DRG-AZATIOPRINA -> CH-39",
            ],
            "other_primary_chapters_pending": [
                "Pralidoxima (2-PAM) y plaguicidas inhibidores de colinesterasa (organofosforados/carbamatos) -> CH-12 (Inhibidores y reactivadores anticolinesterásicos, pp. 392-415); Atropina ya cargada en CH-11 (DRG-ATROPINA).",
                "Tamoxifeno y Raloxifeno -> CH-48 / CH-73 (aprobados para quimioprevención de cáncer mamario, pp. 2830-2832).",
                "Piridoxina (vitamina B6, 25 mg/día junto con penicilamina, p. 2861), Ácido ascórbico (ascorbato, p. 2855), α-Tocoferol (vitamina E, p. 2831), Cinc y Hierro oral/parenteral -> CH-45.",
                "Trióxido de arsénico (citado p. 2848 para leucemia promielocítica aguda) -> CH-70.",
                "Vacunas contra hepatitis B y VPH (citadas pp. 2830, 2834) -> CH-40.",
                "Retinoides (citados p. 2832) -> CH-70 / CH-75.",
            ],
            "excluded_environmental_toxicants_and_non_drugs": [
                "Metales y metaloides ambientales tóxicos (no son principios activos terapéuticos): Plomo (Pb, tetraetilo de plomo), Mercurio (Hg0, Hg1+, Hg2+, MeHg+, timerosal), Arsénico inorgánico y Arsano (AsH3), Cadmio (Cd), Cromo (CrVI/CrIII), Berilio, Cobalto, Níquel (Cuadro 76-3 pp. 2835-2855).",
                "Carcinógenos ambientales/industriales (Cuadro 76-1 pp. 2828-2834): NNK, Benzo[a]pireno (PAH), 2-Aminonaftaleno, Aflatoxina B1, Ésteres de forbol (TPA), Dietilestilbestrol, Asbestos, TCDD (dioxinas).",
                "Plaguicidas, perturbadores endocrinos y contaminantes orgánicos persistentes (pp. 2862-2873): DDT/DDE/DDD, 2,4,5-TCP/Agente Naranja, Malatión (microbioma p. 2873), Ftalatos (DEHP, DINP, DMP, DEP), Bisfenol A (BPA), PFAS (PFOA, PFOS, PFHxS, GenX), PM2.5.",
                "Nutracéuticos/extractos vegetales en fase II sin registro farmacológico (Cuadro 76-2 pp. 2831, 2834): Isotiocianato de fenetilo, Catequina (polifenoles de té verde), Cúrcuma, Clorofilina (100 mg/comida fase II).",
                "Reactivo de investigación de laboratorio (Recuadro 76-1 p. 2858): EGTA (ácido etilenglicol-bis(β-aminoetil éter)-N,N,N,N-tetraacético).",
            ],
        },
        "deferred_cross_chapter_interactions": [
            "Deferasirox x Anticonceptivos hormonales orales (inducción CYP3A4 que reduce eficacia anticonceptiva; FDA label Jadenu Sec. 7.2 y 8.3) — pendiente PR CH-48.",
            "Deferasirox x Busulfán / Paclitaxel (aumento de exposición; FDA label Jadenu Sec. 7.3 y 7.7) — pendiente PR CH-70.",
            "Penicilamina / Trientina / Dimercaprol x Sales medicinales de hierro y suplementos de cinc/piridoxina (quelación intraluminal o complejos nefrotóxicos con BAL) — pendiente PR CH-45.",
            "Deferoxamina x Ácido ascórbico (>200 mg/día aumenta disponibilidad de hierro y toxicidad cardiaca; FDA label Desferal Sec. 2.4) — pendiente PR CH-45.",
            "Deferoxamina x Galio-67 (distorsión de gammagrafía; suspender 48 h antes) — agente diagnóstico fuera de catálogo terapéutico.",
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
    (CHAPTERS_DIR / "CH-76.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-76 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers), {cov['interactions_count']} interactions, "
        f"{cov['patient_context_rules_count']} ctx, {cov['adverse_reactions_count']} adr, "
        f"{cov['therapeutic_alternatives_count']} alt. Action labels: {dict(label_counts)}. "
        f"Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
