#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-44.audit.json), and idempotent SQL delta migration
(20261228135600_vademecum_ch44.sql) for Goodman & Gilman 14e,
Chapter 44: Farmacología pulmonar (pp. 1630-1679, Peter J. Barnes).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters existing CH-44 records (4 families, 9 published drugs,
  14 interactions, 6 context rules, 5 ADRs, 2 alternatives)
  or any other chapter.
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
    / "20261228135600_vademecum_ch44.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch44_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch44_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 44 (pp. 1630-1679, Peter J. Barnes; referencias cruzadas "
    "Cap. 11 pp. 375-387, Cap. 36 p. 1332, Cap. 41 pp. 1514 y 1516, Cap. 50 pp. 1893-1895 y 1908): "
    "inventario real congelado en 46 principios activos primarios (9 previos publicados sin modificar "
    "[DRG-AMINOFILINA, DRG-BECLOMETASONA, DRG-BUDESONIDA, DRG-FLUTICASONA, DRG-FORMOTEROL, "
    "DRG-IPRATROPIO, DRG-MONTELUKAST, DRG-SALBUTAMOL, DRG-TEOFILINA] + 37 nuevos: 10 con dosis adulta "
    "numérica en Goodman 14e [DRG-TIOTROPIO, DRG-UMECLIDINIO, DRG-ACLIDINIO, DRG-GLUCOPIRROLATO, "
    "DRG-CICLESONIDA, DRG-ZAFIRLUKAST, DRG-ZILEUTON, DRG-TEZEPELUMAB, DRG-BENZONATATO, DRG-DOXAPRAM], "
    "11 con NULL en Goodman o errata editorial de imprenta corregida [Roflumilast 500 mcg vs errata "
    "'500 mg' p. 1646] rellenados estrictamente desde openFDA con setid/fecha [DRG-ROFLUMILAST, "
    "DRG-ENSIFENTRINA, DRG-MOMETASONA, DRG-OMALIZUMAB, DRG-MEPOLIZUMAB, DRG-RESLIZUMAB, "
    "DRG-BENRALIZUMAB, DRG-DUPILUMAB, DRG-CROMOGLICATO-SODICO, DRG-DORNASA-ALFA, DRG-GUAIFENESINA], "
    "y 16 bloqueados explícitamente con guardia_adult_dosing=NULL y dosing_source=NULL [DRG-FLUNISOLIDA, "
    "DRG-SULFATO-MAGNESIO, DRG-NEDOCROMIL, DRG-DOXOFILINA, DRG-ENPROFILINA, DRG-PRANLUKAST, "
    "DRG-BAMBUTEROL, DRG-TULOBUTEROL, DRG-RIMITEROL, DRG-CARBOCISTEINA, DRG-METILCISTEINA, "
    "DRG-ERDOSTEINA, DRG-BROMHEXINA, DRG-MOGUISTEINA, DRG-GEFAPIXANT, DRG-ALMITRINA]; además 11 "
    "agonistas β de CH-14 y demás fármacos de otros capítulos reutilizados sin duplicación), "
    "10 familias (4 previas + 6 nuevas: FAM-ANTICOLINERGICOS-INHALADOS, FAM-INHIBIDORES-PDE4, "
    "FAM-BIOLOGICOS-ASMA, FAM-CROMONAS, FAM-MUCOLITICOS-EXPECTORANTES, FAM-ESTIMULANTES-RESPIRATORIOS), "
    "50 interacciones (14 previas + 36 nuevas sin duplicar ningún par previo y con 0 stubs ni familias "
    "huérfanas), 26 reglas de contexto (6 previas + 20 nuevas), 21 RAM (5 previas + 16 nuevas) y "
    "12 alternativas terapéuticas (2 previas + 10 nuevas). Todo lo nuevo queda en "
    "pending_clinical_approval (0 publicaciones, 0 escrituras en qx)."
)

FDA_SOURCES_CH44 = [
    {
        "drug_id": "DRG-ROFLUMILAST",
        "inn_es": "Roflumilast",
        "label_drug": "Roflumilast tablets (500 mcg; 250 mcg titration)",
        "goodman_note": "Goodman 14e ed. española p. 1646 imprime errata 1000x ('comprimido de 500 mg') y p. 1671 omite cifra (y escribe 'CYP4A3'); dosis adulta verificada 500 mcg/día vía openFDA.",
        "set_id": "30dd6eae-6435-cae1-e063-6294a90a003b",
        "published_date": "2026-12-17",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:30dd6eae-6435-cae1-e063-6294a90a003b",
    },
    {
        "drug_id": "DRG-ENSIFENTRINA",
        "inn_es": "Ensifentrina",
        "label_drug": "Ohtuvayre (ensifentrine inhalation suspension 3 mg/2.5 mL)",
        "goodman_note": "Goodman 14e p. 1646 la cita en fase III para EPOC sin pauta numérica; posteriormente aprobada por FDA.",
        "set_id": "e6433c98-41a0-4f99-8f7f-d0e9db6e3f40",
        "published_date": "2026-10-13",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:e6433c98-41a0-4f99-8f7f-d0e9db6e3f40",
    },
    {
        "drug_id": "DRG-MOMETASONA",
        "inn_es": "Mometasona",
        "label_drug": "ASMANEX HFA / ASMANEX TWISTHALER (mometasone furoate inhalation)",
        "goodman_note": "Goodman 14e pp. 1655, 1657 cita equivalencia de clase <=400 mcg/día sin esquema propio por dispositivo.",
        "set_ids": [
            {
                "formulation": "ASMANEX HFA (pMDI)",
                "set_id": "0c6d63da-41bc-4894-bead-198e66c848ac",
                "published_date": "2026-07-07",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0c6d63da-41bc-4894-bead-198e66c848ac",
            },
            {
                "formulation": "ASMANEX TWISTHALER (DPI)",
                "set_id": "10b36fb2-6b0d-4f20-b197-3564d6f594b9",
                "published_date": "2026-07-07",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:10b36fb2-6b0d-4f20-b197-3564d6f594b9",
            },
        ],
    },
    {
        "drug_id": "DRG-OMALIZUMAB",
        "inn_es": "Omalizumab",
        "label_drug": "XOLAIR (omalizumab subcutaneous injection)",
        "goodman_note": "Goodman 14e p. 1661 indica SC cada 2-4 semanas según IgE basal y p. 1671 remite explícitamente al prospecto FDA.",
        "set_id": "7f6a2191-adfb-48b9-9bfa-0d9920479f0d",
        "published_date": "2026-11-13",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:7f6a2191-adfb-48b9-9bfa-0d9920479f0d",
    },
    {
        "drug_id": "DRG-MEPOLIZUMAB",
        "inn_es": "Mepolizumab",
        "label_drug": "Nucala (mepolizumab subcutaneous injection)",
        "goodman_note": "Goodman 14e p. 1661 indica SC cada 4 semanas sin cifra y p. 1671 remite al prospecto FDA.",
        "set_id": "fefb887c-e4ac-431e-8893-e9d1a5a63fea",
        "published_date": "2025-08-06",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:fefb887c-e4ac-431e-8893-e9d1a5a63fea",
    },
    {
        "drug_id": "DRG-RESLIZUMAB",
        "inn_es": "Reslizumab",
        "label_drug": "CINQAIR (reslizumab intravenous infusion)",
        "goodman_note": "Goodman 14e p. 1661 indica IV cada 4 semanas sin mg/kg y p. 1671 remite al prospecto FDA.",
        "set_id": "053b9158-2a5b-48b9-bf47-5fa78a35ec33",
        "published_date": "2020-02-29",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:053b9158-2a5b-48b9-bf47-5fa78a35ec33",
    },
    {
        "drug_id": "DRG-BENRALIZUMAB",
        "inn_es": "Benralizumab",
        "label_drug": "FASENRA (benralizumab subcutaneous injection)",
        "goodman_note": "Goodman 14e p. 1661 indica SC cada 8 semanas sin mg y p. 1671 remite al prospecto FDA.",
        "set_id": "da6aca1a-19ed-44a4-abb7-696c7d58b784",
        "published_date": "2026-05-13",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:da6aca1a-19ed-44a4-abb7-696c7d58b784",
    },
    {
        "drug_id": "DRG-DUPILUMAB",
        "inn_es": "Dupilumab",
        "label_drug": "Dupixent (dupilumab subcutaneous injection)",
        "goodman_note": "Goodman 14e p. 1662 indica SC cada 2 semanas sin mg y p. 1671 remite al prospecto FDA.",
        "set_id": "595f437d-2729-40bb-9c62-c8ece1f82780",
        "published_date": "2026-04-22",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:595f437d-2729-40bb-9c62-c8ece1f82780",
    },
    {
        "drug_id": "DRG-CROMOGLICATO-SODICO",
        "inn_es": "Cromoglicato sódico",
        "label_drug": "Cromolyn Sodium Inhalation Solution USP (20 mg/2 mL unit-dose vial)",
        "goodman_note": "Goodman 14e pp. 1634, 1663 no incluye posología numérica adulta.",
        "set_id": "0209cd6c-5c43-0b93-e063-6294a90ac964",
        "published_date": "2025-12-10",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0209cd6c-5c43-0b93-e063-6294a90ac964",
    },
    {
        "drug_id": "DRG-DORNASA-ALFA",
        "inn_es": "Dornasa alfa",
        "label_drug": "Pulmozyme (dornase alfa inhalation solution 2.5 mg/2.5 mL)",
        "goodman_note": "Goodman 14e p. 1665 no incluye dosis numérica.",
        "set_id": "d8c78a7e-ff99-48f3-8952-643ec2ea0f86",
        "published_date": "2025-12-17",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:d8c78a7e-ff99-48f3-8952-643ec2ea0f86",
    },
    {
        "drug_id": "DRG-GUAIFENESINA",
        "inn_es": "Guaifenesina",
        "label_drug": "Mucinex (guaifenesin 600 mg extended-release tablets)",
        "goodman_note": "Goodman 14e pp. 1665-1666 la cita como único expectorante aprobado por FDA sin cifra posológica.",
        "set_id": "0129f47d-abc2-414c-b4e1-1064c5d6a623",
        "published_date": "2024-07-25",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0129f47d-abc2-414c-b4e1-1064c5d6a623",
    },
]

BLOCKED_NULL_CH44 = [
    {
        "drug_id": "DRG-FLUNISOLIDA",
        "inn_es": "Flunisolida",
        "goodman_pages": "p. 1657; Cap. 50 pp. 1894, 1908",
        "reason": "Sin dosis inhalada pulmonar en Goodman 14e; la formulación pulmonar inhalada (AeroSpan) está descontinuada en EE.UU. y openFDA/DailyMed solo conservan spray nasal para rinitis (se bloquea en NULL para evitar confusión de vía en asma).",
    },
    {
        "drug_id": "DRG-SULFATO-MAGNESIO",
        "inn_es": "Sulfato de magnesio",
        "goodman_pages": "p. 1651",
        "reason": "Goodman 14e p. 1651 recomienda MgSO4 IV o nebulizado en asma aguda grave (FEV1 <30%) sin dosis numérica; la etiqueta openFDA IV (setid 5176ed24-015e-43fe-9eb4-85098debf5f1, 2026-11-02) aprueba únicamente hipomagnesemia y eclampsia/preeclampsia, no broncodilatación asmática.",
    },
    {
        "drug_id": "DRG-NEDOCROMIL",
        "inn_es": "Nedocromil sódico",
        "goodman_pages": "p. 1663",
        "reason": "Sin dosis adulta en Goodman 14e (ya no recomendado para asma) y 0 etiquetas en openFDA (HTTP 404) ni DailyMed.",
    },
    {
        "drug_id": "DRG-DOXOFILINA",
        "inn_es": "Doxofilina",
        "goodman_pages": "p. 1647",
        "reason": "Disponible solo en algunos países fuera de EE.UU.; sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-ENPROFILINA",
        "inn_es": "Enprofilina",
        "goodman_pages": "p. 1647",
        "reason": "Sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-PRANLUKAST",
        "inn_es": "Pranlukast",
        "goodman_pages": "p. 1659; Cap. 41 p. 1516",
        "reason": "No disponible en EE.UU. (p. 1659); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-BAMBUTEROL",
        "inn_es": "Bambuterol",
        "goodman_pages": "p. 1638",
        "reason": "No disponible en EE.UU. (p. 1638); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-TULOBUTEROL",
        "inn_es": "Tulobuterol",
        "goodman_pages": "p. 1638",
        "reason": "No disponible en EE.UU. (p. 1638); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-RIMITEROL",
        "inn_es": "Rimiterol",
        "goodman_pages": "p. 1638",
        "reason": "No disponible en EE.UU. (p. 1638); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-CARBOCISTEINA",
        "inn_es": "Carbocisteína",
        "goodman_pages": "p. 1665",
        "reason": "Disponible solo fuera de EE.UU. (p. 1665); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-METILCISTEINA",
        "inn_es": "Metilcisteína",
        "goodman_pages": "p. 1665",
        "reason": "Disponible solo fuera de EE.UU. (p. 1665); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-ERDOSTEINA",
        "inn_es": "Erdosteína",
        "goodman_pages": "p. 1665",
        "reason": "Disponible solo fuera de EE.UU. (p. 1665); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-BROMHEXINA",
        "inn_es": "Bromhexina",
        "goodman_pages": "p. 1665",
        "reason": "Disponible solo fuera de EE.UU. (p. 1665); sin dosis adulta en Goodman 14e, 0 etiquetas en openFDA (HTTP 404) y DailyMed solo contiene 3 registros de polvo a granel (API powder) sin etiqueta clínica humana.",
    },
    {
        "drug_id": "DRG-MOGUISTEINA",
        "inn_es": "Moguisteína",
        "goodman_pages": "p. 1666",
        "reason": "No disponible en EE.UU. (p. 1666); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-GEFAPIXANT",
        "inn_es": "Gefapixant",
        "goodman_pages": "p. 1667",
        "reason": "Sin dosis adulta en Goodman 14e y 0 etiquetas aprobadas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-ALMITRINA",
        "inn_es": "Almitrina",
        "goodman_pages": "pp. 1667-1668",
        "reason": "Disponibilidad restringida en la mayoría de los países (incluido EE.UU.) por neuropatía periférica (p. 1668); sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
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


def _write_ch44_migration(ch44_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_new_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH44)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261228135600_vademecum_ch44.sql",
        "-- Ref: #1356 (Vademécum Nivel 1 Tanda 1 orden #5 — completar CH-44)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 44 (pp. 1630-1679, Peter J. Barnes)",
        "--         + cross-refs Cap. 11 (pp. 375-387), Cap. 36 (p. 1332), Cap. 41",
        "--         (pp. 1514, 1516), Cap. 50 (pp. 1893-1895, 1908), con relleno",
        "--         exclusivo de NULL adulto (y corrección de errata Roflumilast",
        "--         500 mcg vs '500 mg' p. 1646) vía openFDA (11 fármacos).",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing 299 published rows (incl. 9 from CH-44)",
        "--     remain untouched.",
        "--   * 16 new blocked molecules keep guardia_adult_dosing = NULL and",
        "--     dosing_source = NULL (dose gate intact).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 1) Update CH-44 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch44_unit),
        "",
        "-- 2) Insert 6 new CH-44 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend([
        "",
        "-- 3) Insert 37 new CH-44 active ingredients (10 Goodman 14e, 11 FDA label, 16 blocked NULL).",
    ])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend(["", "-- 4) Insert 36 new CH-44 interactions (pending_clinical_approval, zero pair duplicates)."])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", "-- 5) Insert 20 new CH-44 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", "-- 6) Insert 16 new CH-44 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", "-- 7) Insert 10 new CH-44 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch44$",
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
        "    v_prev_pub_ch44 int;",
        "    v_new_fams_pend int;",
        "    v_new_ints_pend int;",
        "    v_new_ctx_pend int;",
        "    v_new_adr_pend int;",
        "    v_new_alt_pend int;",
        "BEGIN",
        "    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count",
        "    INTO v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt",
        "    FROM public.vademecum_chapters WHERE id = 'CH-44';",
        "",
        "    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        "       OR v_ch_drugs <> 46 OR v_ch_ints <> 50 OR v_ch_ctx <> 26 OR v_ch_adr <> 21 OR v_ch_alt <> 12 THEN",
        "        RAISE EXCEPTION 'CH-44 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> 299 THEN",
        "        RAISE EXCEPTION 'CH-44 migration must publish 0 rows (expected 299 approved_published, got %)', v_pub_total;",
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
        "    IF v_new_pend <> 37 OR v_new_goodman <> 10 OR v_new_fda <> 11 OR v_new_blocked <> 16 THEN",
        "        RAISE EXCEPTION 'CH-44 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_new_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        "    ) <> 16 THEN",
        "        RAISE EXCEPTION 'CH-44 new blocked drugs must keep NULL dosing and stay pending';",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_prev_pub_ch44",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE id IN ('DRG-AMINOFILINA', 'DRG-BECLOMETASONA', 'DRG-BUDESONIDA', 'DRG-FLUTICASONA', 'DRG-FORMOTEROL', 'DRG-IPRATROPIO', 'DRG-MONTELUKAST', 'DRG-SALBUTAMOL', 'DRG-TEOFILINA')",
        "      AND publication_status = 'approved_published';",
        "    IF v_prev_pub_ch44 <> 9 THEN",
        "        RAISE EXCEPTION 'Existing 9 published CH-44 drugs must remain approved_published (got %)', v_prev_pub_ch44;",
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
        "    IF v_new_fams_pend <> 6 OR v_new_ints_pend <> 36 OR v_new_ctx_pend <> 20 OR v_new_adr_pend <> 16 OR v_new_alt_pend <> 10 THEN",
        "        RAISE EXCEPTION 'CH-44 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch44$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-44",
        families=FAMILIES,
        ingredients=INGREDIENTS,
        interactions=INTERACTIONS,
        context_rules=CONTEXT_RULES,
        adverse_reactions=ADVERSE_REACTIONS,
        alternatives=THERAPEUTIC_ALTERNATIVES,
        validation_notes=VALIDATION_NOTES,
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
        print(f"CH-44 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Strict invariants: expected global counts, 0 updates to existing records,
    # exact dosing gate split (21 dosed + 16 blocked NULL), 0 orphan target families.
    if (
        len(families) != 135
        or len(ingredients) != 497
        or len(interactions) != 742
        or len(context_rules) != 405
        or len(adrs) != 266
        or len(alternatives) != 167
    ):
        print(
            f"UNEXPECTED TABLE COUNTS: fam={len(families)} ing={len(ingredients)} "
            f"int={len(interactions)} ctx={len(context_rules)} adr={len(adrs)} alt={len(alternatives)}",
            file=sys.stderr,
        )
        return 1

    for tbl_name, stat in audit["merge_stats"].items():
        if stat["updated"] != 0:
            print(f"UNEXPECTED UPDATE IN {tbl_name}: {stat}", file=sys.stderr)
            return 1

    dosed_new = [d for d in INGREDIENTS if vv.has_actual_adult_dose(d.get("guardia_adult_dosing"))]
    blocked_new = [d for d in INGREDIENTS if not vv.has_actual_adult_dose(d.get("guardia_adult_dosing"))]
    if len(dosed_new) != 21 or len(blocked_new) != 16 or any(
        d.get("guardia_adult_dosing") is not None or d.get("dosing_source") is not None
        for d in blocked_new
    ):
        print(f"DOSE GATE SPLIT FAILED: dosed={len(dosed_new)}, blocked={len(blocked_new)}", file=sys.stderr)
        return 1

    by_id = {r["id"]: r for r in ingredients}
    parent_by_fam = {f["id"]: f.get("parent_family_id") for f in families}
    pub_ids = {
        r["id"]
        for r in ingredients
        if r["validation_status"] == "validated"
        and (
            (r["monograph_status"] == "validated_monograph" and vv.has_actual_adult_dose(r.get("guardia_adult_dosing")))
            or r["monograph_status"] == "interaction_trigger"
        )
    }
    if len(pub_ids) != 413:
        print(f"EXPECTED 413 pub_ids, got {len(pub_ids)}", file=sys.stderr)
        return 1
    pub_fams: set[str] = set()
    for did in pub_ids:
        row = by_id[did]
        stack = ([row["family_id"]] if row.get("family_id") else []) + list(row.get("pk_classifier_families") or [])
        while stack:
            cur = stack.pop()
            if cur in pub_fams:
                continue
            pub_fams.add(cur)
            if parent_by_fam.get(cur):
                stack.append(parent_by_fam[cur])
    orphan = {
        it["target_family_id"]
        for it in interactions
        if it.get("validation_status") == "validated"
        and it.get("drug_a_id") in pub_ids
        and it.get("target_family_id")
        and it["target_family_id"] not in pub_fams
    }
    if orphan:
        print(f"ORPHAN TARGET FAMILIES DETECTED: {orphan}", file=sys.stderr)
        return 1

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch44_unit = next(u for u in inventory["units"] if u["id"] == "CH-44")
    _write_ch44_migration(ch44_unit)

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
        "issue_ref": "#1356",
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 44: Farmacología pulmonar",
            "author": "Peter J. Barnes",
            "pages_pdf": "1630-1679",
            "page_count": 50,
            "bibliography_pages": "1672-1679 (8 págs)",
            "cross_chapter_pages_consulted": {
                "CH-11": "375, 377-378, 380-384, 387 (LAMA / glucopirrolato PK)",
                "CH-36": "1332 (Zafirlukast x Warfarina vía CYP2C9)",
                "CH-41": "1514, 1516 (Zileutón / Zafirlukast / Pranlukast)",
                "CH-50": "1893-1895, 1908 (Corticoesteroides inhalados vs sistémicos)",
                "CH-60": "2212 (Claritromicina x metilxantinas)",
            },
            "editorial_errata_caught": [
                "Roflumilast p. 1646: la traducción al español imprime 'comprimido de 500 mg' (error de imprenta 1000x); verificado y corregido a 500 mcg/día (con inicio opcional 250 mcg/día x 4 sem) desde etiqueta oficial openFDA (setid 30dd6eae-6435-cae1-e063-6294a90a003b, 2026-12-17).",
                "Roflumilast p. 1671: el cuadro resumen imprime 'CYP4A3' en lugar de 'CYP3A4' (correcto en el texto principal p. 1646).",
            ],
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 31,
                "interactions": 42,
                "note": "Estimación paramétrica previa en #1325 y #1356; no es dato.",
            },
            "existing_loaded": {
                "families": 4,
                "active_ingredients": 9,
                "interactions": 14,
                "patient_context_rules": 6,
                "adverse_reactions": 5,
                "therapeutic_alternatives": 2,
            },
            "new_added_ch44": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch44": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-44"),
                "active_ingredients": ch44_unit["drugs_extracted"],
                "interactions": ch44_unit["interactions_count"],
                "patient_context_rules": ch44_unit["context_rules_count"],
                "adverse_reactions": ch44_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch44_unit["alternatives_count"],
            },
        },
        "dosing_breakdown_new_37": {
            "goodman_14e_numeric_10": [
                {"drug_id": d["id"], "inn_es": d["inn_es"], "source_pages": d["source_pages"]}
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_label_for_goodman_null_or_erratum_11": FDA_SOURCES_CH44,
            "dailymed_for_goodman_null_0": [],
            "blocked_explicit_null_dose_gate_16": BLOCKED_NULL_CH44,
        },
        "existing_ch44_untouched": {
            "published_drugs_9": [
                "DRG-AMINOFILINA",
                "DRG-BECLOMETASONA",
                "DRG-BUDESONIDA",
                "DRG-FLUTICASONA",
                "DRG-FORMOTEROL",
                "DRG-IPRATROPIO",
                "DRG-MONTELUKAST",
                "DRG-SALBUTAMOL",
                "DRG-TEOFILINA",
            ],
            "families_4": [
                "FAM-AGONISTAS-BETA2",
                "FAM-ANTILEUCOTRIENOS",
                "FAM-CORTICOIDES-INHALADOS",
                "FAM-METILXANTINAS",
            ],
            "interactions_14": [
                "INT-T181-A3-013", "INT-T181-A3-014", "INT-T181-A3-020", "INT-T181-A3-021",
                "INT-T181-A3-022", "INT-T181-A3-023", "INT-T181-A3-024", "INT-T181-A3-025",
                "INT-T181-A3-026", "INT-T181-A3-027", "INT-T181-A3-028", "INT-T181-A3-029",
                "INT-T181-A3-030", "INT-T181-A3-032",
            ],
            "cross_chapter_interactions_preserving_ch44_7": [
                "INT-APP02-045", "INT-CH14-062", "INT-CH42-030", "INT-CH42-031",
                "INT-CH57-018", "INT-CH60-011", "INT-T181-A3-031",
            ],
        },
        "existing_other_chapters_reused_without_duplication": {
            "CH-14_beta_agonists_11": [
                "DRG-ISOPROTERENOL", "DRG-LEVALBUTEROL", "DRG-METAPROTERENOL", "DRG-TERBUTALINA",
                "DRG-PIRBUTEROL", "DRG-FENOTEROL", "DRG-ARFORMOTEROL", "DRG-SALMETEROL",
                "DRG-INDACATEROL", "DRG-VILANTEROL", "DRG-OLODATEROL",
            ],
            "other_chapters": [
                "DRG-ATROPINA (CH-11)",
                "DRG-PREDNISONA, DRG-HIDROCORTISONA, DRG-METILPREDNISOLONA (CH-50); Prednisolona y Triamcinolona pertenecen a CH-50 (Cuadro 50-2 p. 1893)",
                "DRG-N-ACETILCISTEINA (CH-76, ya cuenta con CTX-T181-A5-042 de CH-44)",
                "DRG-CODEINA, DRG-MORFINA, DRG-DEXTROMETORFANO, DRG-NALOXONA (CH-23); Folcodina (p. 853), Metadona y Dihidrocodeína pertenecen a CH-23",
                "DRG-DIAZEPAM, DRG-FLUMAZENIL (CH-22)",
                "DRG-PREGABALINA (CH-20); Gabapentina pertenece a CH-20",
                "DRG-FUROSEMIDA (CH-29); Acetazolamida (citada explícitamente como cap. 29 en p. 1668) y Manitol (pp. 1040-1042) pertenecen a CH-29",
                "DRG-CETIRIZINA (CH-43); Azelastina pertenece a CH-43",
                "DRG-CICLOSPORINA (CH-39), DRG-METOTREXATO (CH-70)",
            ],
        },
        "excluded_experimental_or_non_monograph": [
            "Cromakalim / Levcromakalim (p. 1651): desarrollo detenido por efectos adversos cardiovasculares y falta de eficacia en asma.",
            "VIP / Ro 25-1533, activadores maxi-K, inhibidores de rho-cinasa/MLCK/miosina, agonistas TAS2R (p. 1651): experimentales/preclínicos.",
            "CHF6001 (tanimilast, p. 1645), MABA (p. 1645), esteroides disociados / agonistas GR no esteroides (p. 1658): en investigación clínica.",
            "Fevipiprant (antagonista DP2, p. 1663): desarrollo detenido tras fracaso de criterio primario.",
            "Golimumab, Infliximab (p. 1662), Canakinumab, Brodalumab (p. 1664), Losmapimod (p. 1664), inhibidor EGFR nebulizado BIBW 2948 BS (p. 1665): ineficaces o tóxicos en asma/EPOC.",
            "Anticuerpos anti-IL-33/ST2, antagonistas CCR4, inhibidores de triptasa/MMP9/NLRP3, antagonistas TRPV1/TRPA1/TRPV4 (pp. 1664, 1667): en investigación/fallidos.",
            "Cafeína y Teobromina (pp. 1647, 1666): xantinas dietéticas naturales de referencia estructural/experimental, no monografías farmacéuticas del capítulo.",
            "Solución salina hipertónica nebulizada (p. 1665), inmunoterapia con alérgenos (pp. 1662-1663), sales de oro / IVIG (p. 1660) y combinaciones fijas (modeladas vía sus principios individuales).",
        ],
        "deferred_cross_chapter_interactions": [
            "Roflumilast x Enoxacina (p. 1646) — Enoxacina no existe en active_ingredients.json (cubierto por clase CYP1A2/3A4 en INT-CH44-001..005)",
            "Tezepelumab / Biológicos de asma x Vacunas de microorganismos vivos atenuados (pp. 1671-1672) — vacunas pertenecen a CH-40 (pendiente PR CH-40)",
        ],
        "governance": {
            "publication_status": "pending_clinical_approval",
            "rows_published": 0,
            "qx_writes": 0,
            "migration_applied": False,
            "presentations_modified": False,
            "patient_faq_modified": False,
        },
    }
    (CHAPTERS_DIR / "CH-44.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-44 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers), {cov['interactions_count']} interactions, "
        f"{cov['patient_context_rules_count']} ctx, {cov['adverse_reactions_count']} adr, "
        f"{cov['therapeutic_alternatives_count']} alt. Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
