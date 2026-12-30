#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-74.audit.json), and idempotent SQL delta migration
(20261230147100_vademecum_ch74.sql) for Goodman & Gilman 14e, Chapter 74:
Farmacología ocular (pp. PDF 2718-2759).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters existing records from any other chapter (updated = 0).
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
    / "20261230147100_vademecum_ch74.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch74_data_clinical import (  # noqa: E402
    ACTION_LABEL_SEVERITY_MAP,
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch74_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 74 (Farmacología ocular, pp. PDF 2718-2759, "
    "Upneet K. Bains; Zeba A. Syed; Jeffrey D. Henderer; Christopher J. Rapuano; con "
    "referencias cruzadas explícitas a Caps. 11, 14, 25, 29, 42, 43, 44, 50, 57, 60, 61, 62): "
    "inventario real congelado desde 0 previos en 35 principios activos primarios nuevos "
    "(9 con dosis adulta numérica en Goodman 14e [Bimatoprost, Homatropina, Ciclopentolato, "
    "Tropicamida, Acetónido de fluocinolona, Pegaptanib, Aflibercept, Ranibizumab, "
    "Brolucizumab], 20 con NULL en Goodman rellenados estrictamente desde etiquetas "
    "monoterapia de openFDA con set_id/fecha verificados [Latanoprost, Travoprost, "
    "Tafluprost, Latanoprosteno bunod, Dorzolamida, Brinzolamida, Netarsudil, Levobunolol, "
    "Nafazolina, Tetrahidrozolina, Difluprednato, Fluorometolona, Etabonato de loteprednol, "
    "Bromfenaco, Nepafenaco, Lifitegrast, Cenegermin, Besifloxacina, Natamicina, "
    "Verteporfina], y 6 bloqueados explícitamente en NULL por carecer de dosis numérica "
    "en Goodman y de etiqueta monoterapia activa en openFDA/DailyMed [Ripasudil, Lodoxamida, "
    "Ocriplasmina, Hidroxianfetamina, Antazolina, Propamidina]), 6 familias nuevas "
    "(FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES, FAM-INHIBIDORES-RHO-CINASA, "
    "FAM-CORTICOESTEROIDES-OFTALMICOS, FAM-INHIBIDORES-LFA1-OCULARES, "
    "FAM-ANTAGONISTAS-VEGF-OCULARES, FAM-TERAPIA-FOTODINAMICA-OCULAR; reutilizando sin "
    "modificar familias existentes de CH-11/14/29/42/43/44/57/61), 45 interacciones "
    "clasificadas con las seis etiquetas de acción médica (#1431: 4 NO DAR, 12 EVITAR, "
    "6 NO SIRVE, 4 AJUSTAR DOSIS, 4 SEPARAR HORARIOS, 15 VIGILAR; condición en la misma "
    "línea y mapeo documentado a severity_tier), 20 reglas de contexto paciente, 18 RAM "
    "(incluidos efectos oculares de fármacos sistémicos citados en pp. 2748-2749) y 12 "
    "alternativas terapéuticas justificadas. Todo lo nuevo queda en pending_clinical_approval "
    "(0 publicaciones, 0 escrituras en qx, dose gate intacto)."
)

FDA_SOURCES_CH74 = [
    {
        "drug_id": "DRG-LATANOPROST",
        "inn_es": "Latanoprost",
        "label_drug": "Latanoprost Ophthalmic Solution 0.005%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2728, 2736-2737 (Cuadro 74-8 indica solución al 0.005% y dosificación c/24h sin especificar cantidad de gotas)",
        "set_id": "113abcc6-6e5c-4a57-ad6a-d69508ee990e",
        "effective_date": "2024-11-29",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:113abcc6-6e5c-4a57-ad6a-d69508ee990e",
    },
    {
        "drug_id": "DRG-TRAVOPROST",
        "inn_es": "Travoprost",
        "label_drug": "Travoprost Ophthalmic Solution, 0.004%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2736-2737 (Cuadro 74-8 indica solución al 0.004% sin pauta numérica de gotas)",
        "set_id": "00dc284f-fd96-423b-bb8f-b90ee13439bf",
        "effective_date": "2026-01-15",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:00dc284f-fd96-423b-bb8f-b90ee13439bf",
    },
    {
        "drug_id": "DRG-TAFLUPROST",
        "inn_es": "Tafluprost",
        "label_drug": "Tafluprost Ophthalmic Solution 0.0015%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2736-2737 (Cuadro 74-8 indica solución al 0.0015% monodosis sin pauta numérica de gotas)",
        "set_id": "5d766054-d13f-462c-bf8a-6462e56ca097",
        "effective_date": "2026-12-10",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:5d766054-d13f-462c-bf8a-6462e56ca097",
    },
    {
        "drug_id": "DRG-LATANOPROSTENO-BUNOD",
        "inn_es": "Latanoprosteno bunod",
        "label_drug": "Latanoprostene Bunod Ophthalmic Solution, 0.024%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2736-2737 (Cuadro 74-8 indica solución al 0.024% sin pauta numérica de gotas)",
        "set_id": "1beedfbd-5e2b-4ab1-ab8e-8320e69af1ea",
        "effective_date": "2025-05-02",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:1beedfbd-5e2b-4ab1-ab8e-8320e69af1ea",
    },
    {
        "drug_id": "DRG-DORZOLAMIDA",
        "inn_es": "Dorzolamida",
        "label_drug": "Dorzolamide Hydrochloride Ophthalmic Solution 2%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2738 (Cuadro 74-9 indica solución al 2% sin número de gotas ni frecuencia)",
        "set_id": "0246463c-6c24-4611-8e22-2d5254ace66a",
        "effective_date": "2026-01-09",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0246463c-6c24-4611-8e22-2d5254ace66a",
    },
    {
        "drug_id": "DRG-BRINZOLAMIDA",
        "inn_es": "Brinzolamida",
        "label_drug": "Azopt (brinzolamide ophthalmic suspension 1%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2738 (Cuadro 74-9 indica suspensión al 1% sin número de gotas ni frecuencia)",
        "set_id": "0afb6589-51ba-432c-aed1-20a12d5d3455",
        "effective_date": "2023-11-24",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0afb6589-51ba-432c-aed1-20a12d5d3455",
    },
    {
        "drug_id": "DRG-NETARSUDIL",
        "inn_es": "Netarsudil",
        "label_drug": "Rhopressa (netarsudil ophthalmic solution 0.02%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2739 (Cuadro 74-10 indica solución al 0.02% sin número de gotas ni frecuencia)",
        "set_id": "7d4f0e3a-5b86-4c43-982a-813b22ae7e22",
        "effective_date": "2026-01-20",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:7d4f0e3a-5b86-4c43-982a-813b22ae7e22",
    },
    {
        "drug_id": "DRG-LEVOBUNOLOL",
        "inn_es": "Levobunolol",
        "label_drug": "Levobunolol Hydrochloride Ophthalmic Solution 0.5%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2736 (Cuadro 74-7 indica solución al 0.5% sin número de gotas ni frecuencia)",
        "set_id": "5ab1efbe-530b-4787-b40a-c7dbf18161e1",
        "effective_date": "2024-07-24",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:5ab1efbe-530b-4787-b40a-c7dbf18161e1",
    },
    {
        "drug_id": "DRG-NAFAZOLINA",
        "inn_es": "Nafazolina",
        "label_drug": "AquaEase Eye Drops (naphazoline hydrochloride ophthalmic solution)",
        "product_type": "HUMAN OTC DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2735 (Cuadro 74-7 indica solución al 0.1% sin número de gotas ni frecuencia)",
        "set_id": "624387a8-ef71-f994-e063-6294a90a8f2a",
        "effective_date": "2026-12-10",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:624387a8-ef71-f994-e063-6294a90a8f2a",
    },
    {
        "drug_id": "DRG-TETRAHIDROZOLINA",
        "inn_es": "Tetrahidrozolina",
        "label_drug": "Redness Reliever Eye Drops (tetrahydrozoline hydrochloride 0.05%)",
        "product_type": "HUMAN OTC DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2735-2736 (Cuadro 74-7 indica solución al 0.05% sin número de gotas ni frecuencia)",
        "set_id": "44e95d70-f633-1e4e-e063-6294a90a9f21",
        "effective_date": "2026-12-21",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:44e95d70-f633-1e4e-e063-6294a90a9f21",
    },
    {
        "drug_id": "DRG-DIFLUPREDNATO",
        "inn_es": "Difluprednato",
        "label_drug": "Difluprednate Ophthalmic Emulsion 0.05%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2742 (Cuadro 74-11 indica emulsión al 0.05% sin número de gotas ni frecuencia)",
        "set_id": "054ca798-454a-41cc-9d08-97bb8bef5620",
        "effective_date": "2025-02-08",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:054ca798-454a-41cc-9d08-97bb8bef5620",
    },
    {
        "drug_id": "DRG-FLUOROMETOLONA",
        "inn_es": "Fluorometolona",
        "label_drug": "Fluorometholone Ophthalmic Suspension 0.1%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2742 (Cuadro 74-11 indica suspensión 0.1%/0.25% y pomada 0.1% sin pauta numérica)",
        "set_id": "af59c420-789d-4c05-b3fc-c3f855bcac24",
        "effective_date": "2023-12-01",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:af59c420-789d-4c05-b3fc-c3f855bcac24",
    },
    {
        "drug_id": "DRG-LOTEPREDNOL",
        "inn_es": "Etabonato de loteprednol",
        "label_drug": "Loteprednol Etabonate Ophthalmic Suspension 0.5%",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2728, 2742 (Cuadro 74-11 indica suspensiones/geles/pomada sin pauta numérica)",
        "set_id": "08a091a8-748f-acc4-e063-6394a90af4bc",
        "effective_date": "2023-10-26",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:08a091a8-748f-acc4-e063-6394a90af4bc",
    },
    {
        "drug_id": "DRG-BROMFENACO",
        "inn_es": "Bromfenaco",
        "label_drug": "Bromfenac Ophthalmic Solution",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2744 (menciona aprobación FDA como AINE tópico poscataratas sin cifra posológica)",
        "set_id": "08a0591e-6cb3-30ce-e063-6394a90a33fb",
        "effective_date": "2023-10-26",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:08a0591e-6cb3-30ce-e063-6394a90a33fb",
    },
    {
        "drug_id": "DRG-NEPAFENACO",
        "inn_es": "Nepafenaco",
        "label_drug": "ILEVRO (nepafenac ophthalmic suspension 0.3%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2744 (menciona aprobación FDA como AINE tópico poscataratas sin cifra posológica)",
        "set_id": "10f411d3-a81e-074a-e063-6294a90ab547",
        "effective_date": "2026-04-01",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:10f411d3-a81e-074a-e063-6294a90ab547",
    },
    {
        "drug_id": "DRG-LIFITEGRAST",
        "inn_es": "Lifitegrast",
        "label_drug": "Xiidra (lifitegrast ophthalmic solution 5%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2745, 2752-2753 (Cuadro 74-13 indica solución al 5% monodosis sin número de gotas ni intervalo)",
        "set_id": "1a914080-a3c0-44be-b601-0ae3160e77eb",
        "effective_date": "2024-11-21",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:1a914080-a3c0-44be-b601-0ae3160e77eb",
    },
    {
        "drug_id": "DRG-CENEGERMIN",
        "inn_es": "Cenegermin",
        "label_drug": "OXERVATE (cenegermin-bkbj ophthalmic solution 20 mcg/mL)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2753 (describe aprobación FDA 2018 para queratopatía neurotrófica sin cifra posológica)",
        "set_id": "89e4bfec-d710-40ed-8885-5d13ba46b1cd",
        "effective_date": "2026-10-11",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:89e4bfec-d710-40ed-8885-5d13ba46b1cd",
    },
    {
        "drug_id": "DRG-BESIFLOXACINA",
        "inn_es": "Besifloxacina",
        "label_drug": "Besivance (besifloxacin ophthalmic suspension 0.6%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2729 (Cuadro 74-4 indica suspensión al 0.6% sin pauta numérica de gotas)",
        "set_id": "80bf4981-4f86-4d25-83a5-7d5dfe0b22e0",
        "effective_date": "2026-07-23",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:80bf4981-4f86-4d25-83a5-7d5dfe0b22e0",
    },
    {
        "drug_id": "DRG-NATAMICINA",
        "inn_es": "Natamicina",
        "label_drug": "NATACYN (natamycin ophthalmic suspension 5%)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "pp. 2732-2733 (Cuadro 74-6 indica suspensión tópica al 5% sin pauta numérica de gotas)",
        "set_id": "20ede08c-0d39-dc65-e063-6394a90aa3e0",
        "effective_date": "2025-10-30",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:20ede08c-0d39-dc65-e063-6394a90aa3e0",
    },
    {
        "drug_id": "DRG-VERTEPORFINA",
        "inn_es": "Verteporfina",
        "label_drug": "Visudyne (verteporfin for injection)",
        "product_type": "HUMAN PRESCRIPTION DRUG",
        "goodman_pages_without_numeric_adult_regimen": "p. 2751 (Cuadro 74-15 indica 2 mg/mL dosificado en función de la superficie corporal sin consignar la cifra 6 mg/m2)",
        "set_id": "2f0a34ce-3c57-4ac8-b28e-512be807272f",
        "effective_date": "2023-02-24",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:2f0a34ce-3c57-4ac8-b28e-512be807272f",
    },
]

BLOCKED_NULL_CH74 = [
    {
        "drug_id": "DRG-RIPASUDIL",
        "inn_es": "Ripasudil",
        "goodman_pages": "pp. 2738-2740, 2753",
        "reason": (
            "Inhibidor de la Rho cinasa 0.4% citado en Goodman 14e (Cuadro 74-10, p. 2739) "
            "como no disponible en Estados Unidos sin pauta numérica adulta; HTTP 404 en "
            "openFDA y 0 registros en DailyMed. Bloqueado explícitamente en NULL (dose gate intacto)."
        ),
    },
    {
        "drug_id": "DRG-LODOXAMIDA",
        "inn_es": "Lodoxamida",
        "goodman_pages": "p. 2744",
        "reason": (
            "Estabilizador de mastocitos oftálmico (lodoxamida trometamina) citado en Goodman "
            "14e p. 2744 sin dosis numérica adulta; HTTP 404 en openFDA y 0 registros activos "
            "en DailyMed. Bloqueada explícitamente en NULL (dose gate intacto)."
        ),
    },
    {
        "drug_id": "DRG-OCRIPLASMINA",
        "inn_es": "Ocriplasmina",
        "goodman_pages": "pp. 2725, 2752",
        "reason": (
            "Enzima proteolítica intravítrea para tracción vitreomacular citada en Goodman "
            "14e p. 2752 sin cifra posológica numérica; HTTP 404 en openFDA y 0 registros "
            "activos en DailyMed (discontinuada en EE. UU.). Bloqueada explícitamente en NULL."
        ),
    },
    {
        "drug_id": "DRG-HIDROXIANFETAMINA",
        "inn_es": "Hidroxianfetamina",
        "goodman_pages": "pp. 2723, 2735, 2740",
        "reason": (
            "Simpaticomimético diagnóstico (solución al 1% para síndrome de Horner) sin cifra "
            "posológica de gotas en Goodman 14e; HTTP 404 en openFDA y en DailyMed solo existe "
            "combinación fija con tropicamida (Paremyd set_id da8a8a19-ac1b-4160-aac4-c4c57598eb5d), "
            "sin etiqueta de monoterapia. Bloqueada explícitamente en NULL."
        ),
    },
    {
        "drug_id": "DRG-ANTAZOLINA",
        "inn_es": "Antazolina",
        "goodman_pages": "p. 2744",
        "reason": (
            "Antihistamínico H1 citado en Goodman 14e p. 2744 como no disponible en Estados "
            "Unidos (solo en combinación con nafazolina), sin dosis numérica adulta; sin "
            "etiqueta oftálmica en openFDA y 0 registros en DailyMed. Bloqueada en NULL."
        ),
    },
    {
        "drug_id": "DRG-PROPAMIDINA",
        "inn_es": "Propamidina",
        "goodman_pages": "pp. 2733-2734",
        "reason": (
            "Diamidina aromática (isetionato de propamidina) para queratitis por Acanthamoeba "
            "citada en Goodman 14e p. 2733 como no disponible comercialmente en Estados Unidos "
            "sin dosis numérica adulta; HTTP 404 en openFDA y 0 registros en DailyMed. "
            "Bloqueada explícitamente en NULL."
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


def _write_ch74_migration(ch74_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH74)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261230147100_vademecum_ch74.sql",
        "-- Ref: #1471 (Vademécum Nivel 2 — completar CH-74: Farmacología ocular)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 74 (pp. PDF 2718-2759),",
        "--         con relleno exclusivo de NULL adulto vía openFDA (set_id/fecha).",
        "-- Action classification (#1431): NO DAR / EVITAR / NO SIRVE / AJUSTAR DOSIS /",
        "--         SEPARAR HORARIOS / VIGILAR en action_now con mapeo documentado a severity_tier.",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing 299 published rows remain untouched.",
        "--   * 6 blocked molecules (Ripasudil, Lodoxamida, Ocriplasmina, Hidroxianfetamina,",
        "--     Antazolina, Propamidina) keep guardia_adult_dosing = NULL and dosing_source = NULL",
        "--     (dose gate intact).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 1) Update CH-74 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch74_unit),
        "",
        "-- 2) Insert 6 new CH-74 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend(["", "-- 3) Insert 35 new CH-74 active ingredients (9 Goodman 14e, 20 FDA label, 6 blocked NULL)."])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend(["", "-- 4) Insert 45 new CH-74 interactions (pending_clinical_approval, 6 #1431 action labels)."])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", "-- 5) Insert 20 new CH-74 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", "-- 6) Insert 18 new CH-74 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", "-- 7) Insert 12 new CH-74 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch74$",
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
        "    v_new_fams_pend int;",
        "    v_new_ints_pend int;",
        "    v_new_ctx_pend int;",
        "    v_new_adr_pend int;",
        "    v_new_alt_pend int;",
        "BEGIN",
        "    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count",
        "    INTO v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt",
        "    FROM public.vademecum_chapters WHERE id = 'CH-74';",
        "",
        "    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        "       OR v_ch_drugs <> 35 OR v_ch_ints <> 45 OR v_ch_ctx <> 20 OR v_ch_adr <> 18 OR v_ch_alt <> 12 THEN",
        "        RAISE EXCEPTION 'CH-74 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> 299 THEN",
        "        RAISE EXCEPTION 'CH-74 migration must publish 0 rows (expected 299 approved_published, got %)', v_pub_total;",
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
        "    IF v_new_pend <> 35 OR v_new_goodman <> 9 OR v_new_fda <> 20 OR v_new_blocked <> 6 THEN",
        "        RAISE EXCEPTION 'CH-74 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        "    ) <> 6 THEN",
        "        RAISE EXCEPTION 'CH-74 blocked drugs must keep NULL dosing and stay pending';",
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
        "    IF v_new_fams_pend <> 6 OR v_new_ints_pend <> 45 OR v_new_ctx_pend <> 20 OR v_new_adr_pend <> 18 OR v_new_alt_pend <> 12 THEN",
        "        RAISE EXCEPTION 'CH-74 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch74$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-74",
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
                f"CH-74 merge mutated pre-existing rows in {tbl}: updated={st['updated']}"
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
        print(f"CH-74 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Verify every non-NULL new drug matches has_actual_adult_dose strictly
    for d in INGREDIENTS:
        dose = d.get("guardia_adult_dosing")
        if dose is not None and not vv.has_actual_adult_dose(dose):
            print(f"CH-74 DOSE GATE FAILURE: {d['id']} fails has_actual_adult_dose: {dose}", file=sys.stderr)
            return 1

    # Verify every CH-74 interaction carries one of the 6 #1431 medical action labels at start of action_now
    action_label_counts: Counter[str] = Counter()
    action_label_index: list[dict] = []
    for it in INTERACTIONS:
        prefix = it["action_now"].split(" — ", 1)[0]
        if prefix not in ACTION_LABEL_SEVERITY_MAP:
            print(f"CH-74 ACTION LABEL FAILURE: {it['id']} missing #1431 label prefix: {it['action_now']}", file=sys.stderr)
            return 1
        action_label_counts[prefix] += 1
        action_label_index.append({
            "interaction_id": it["id"],
            "action_label": prefix,
            "severity_tier": it["severity_tier"],
            "action_now": it["action_now"],
            "source_pages": it["source_pages"],
        })

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch74_unit = next(u for u in inventory["units"] if u["id"] == "CH-74")
    _write_ch74_migration(ch74_unit)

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
        "issue_ref": "#1471",
        "action_classification_ref": "#1431",
        "action_label_severity_mapping": ACTION_LABEL_SEVERITY_MAP,
        "action_label_counts": dict(action_label_counts),
        "action_label_interactions": action_label_index,
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 74: Farmacología ocular",
            "authors": "Upneet K. Bains; Zeba A. Syed; Jeffrey D. Henderer; Christopher J. Rapuano",
            "pages_pdf": "2718-2759",
            "page_count": 42,
            "tables_audited": [
                "Cuadro 74-1 (p. 2720)", "Cuadro 74-2 (p. 2723)", "Cuadro 74-3 (p. 2726)",
                "Cuadro 74-4 (pp. 2729-2730)", "Cuadro 74-5 (p. 2731)", "Cuadro 74-6 (p. 2733)",
                "Cuadro 74-7 (pp. 2734-2736)", "Cuadro 74-8 (p. 2736, tabla en imagen verificada)",
                "Cuadro 74-9 (p. 2738)", "Cuadro 74-10 (p. 2739)", "Cuadro 74-11 (p. 2742)",
                "Cuadro 74-12 (pp. 2742-2743)", "Cuadro 74-13 (p. 2745)", "Cuadro 74-14 (p. 2747)",
                "Cuadro 74-15 (p. 2751)", "Cuadro 74-16 (p. 2754)",
            ],
            "page_allocation_note": (
                "De las 42 páginas PDF, 11 págs cubren anatomía ocular, barreras hematooculares, "
                "farmacocinética tópica y drenaje nasolagrimal (pp. 2718-2728), 6 págs quimioterapia "
                "antimicrobiana ocular (pp. 2728-2734), 8 págs fármacos autonómicos, prostanoides, "
                "CAI, inhibidores ROCK, glaucoma, uveítis, estrabismo y miopía (pp. 2734-2741), "
                "5 págs antiinflamatorios, inmunomoduladores y antimitóticos (pp. 2741-2746), "
                "3 págs cirugía oftálmica y toxicidad ocular de fármacos sistémicos (pp. 2746-2749), "
                "4 págs diagnóstico, anti-VEGF, terapia fotodinámica, anestesia, ojo seco y córnea "
                "neurotrófica (pp. 2749-2753), 4 págs vitamina A/ciclo visual (pp. 2753-2757) y "
                "3 págs bibliografía (pp. 2757-2759). El inventario real congelado asciende a "
                "35 principios activos primarios nuevos y 45 interacciones frente a la estimación "
                "paramétrica previa +22/+28 de #1325."
            ),
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 22,
                "interactions": 28,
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
            "new_added_ch74": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch74": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-74"),
                "active_ingredients": ch74_unit["drugs_extracted"],
                "interactions": ch74_unit["interactions_count"],
                "patient_context_rules": ch74_unit["context_rules_count"],
                "adverse_reactions": ch74_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch74_unit["alternatives_count"],
            },
        },
        "dosing_breakdown_new_35": {
            "goodman_14e_numeric": [
                {
                    "drug_id": d["id"],
                    "inn_es": d["inn_es"],
                    "source_pages": d["source_pages"],
                }
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_label_for_goodman_null": FDA_SOURCES_CH74,
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH74,
        },
        "excluded_or_cross_chapter_compounds": {
            "already_loaded_in_other_chapters_reused": [
                "Antiglaucomatosos/autonómicos: DRG-TIMOLOL, DRG-BETAXOLOL, DRG-CARTEOLOL, DRG-BRIMONIDINA, DRG-APRACLONIDINA, DRG-FENILEFRINA (CH-14); DRG-ACETAZOLAMIDA, DRG-METAZOLAMIDA, DRG-MANITOL, DRG-GLICERINA (CH-29); DRG-ATROPINA (CH-11)",
                "Corticoides: DRG-DEXAMETASONA, DRG-PREDNISOLONA, DRG-PREDNISONA, DRG-METILPREDNISOLONA, DRG-TRIAMCINOLONA, DRG-BETAMETASONA (CH-50)",
                "AINEs: DRG-FLURBIPROFENO, DRG-KETOROLACO, DRG-DICLOFENACO, DRG-INDOMETACINA (CH-42)",
                "Antialérgicos/inmunomoduladores: DRG-OLOPATADINA, DRG-KETOTIFENO, DRG-EMEDASTINA, DRG-BEPOTASTINA, DRG-AZELASTINA, DRG-ALCAFTADINA, DRG-EPINASTINA (CH-43); DRG-CROMOGLICATO-SODICO, DRG-NEDOCROMIL, DRG-DUPILUMAB (CH-44); DRG-CICLOSPORINA (CH-39)",
                "Antiinfecciosos: DRG-AZITROMICINA, DRG-ERITROMICINA, DRG-CLORANFENICOL, DRG-DOXICICLINA, DRG-TETRACICLINA, DRG-MINOCICLINA, DRG-CLINDAMICINA, DRG-CLARITROMICINA (CH-60); DRG-CIPROFLOXACINA, DRG-MOXIFLOXACINA, DRG-OFLOXACINA, DRG-LEVOFLOXACINA, DRG-GATIFLOXACINA, DRG-SULFACETAMIDA, DRG-SULFADIAZINA, DRG-COTRIMOXAZOL (CH-57); DRG-GENTAMICINA, DRG-TOBRAMICINA, DRG-POLIMIXINA-B (CH-59); DRG-BACITRACINA (CH-58); DRG-FLUCONAZOL, DRG-ITRACONAZOL, DRG-KETOCONAZOL, DRG-VORICONAZOL (CH-61); DRG-ACICLOVIR, DRG-VALACICLOVIR (CH-62); DRG-ETAMBUTOL, DRG-RIFAMPICINA (CH-65)",
                "Anestésicos y sistémicos con toxicidad ocular: DRG-PROPARACAINA, DRG-TETRACAINA, DRG-LIDOCAINA, DRG-BUPIVACAINA, DRG-COCAINA (CH-25); DRG-KETAMINA (CH-24); DRG-AMIODARONA (CH-34); DRG-SILDENAFIL (CH-35); DRG-TADALAFILO, DRG-VARDENAFIL (CH-49); DRG-ETANOL (CH-27)",
            ],
            "other_primary_chapters_pending": [
                "Pilocarpina, Carbacol, Acetilcolina, Escopolamina -> CH-11 (agonistas y antagonistas muscarínicos)",
                "Ecotiofato -> CH-12 (inhibidores anticolinesterásicos; CH-74 p. 2739 remite explícitamente a cap. 12)",
                "Toxina botulínica tipo A (onabotulinumtoxinA, abobotulinumtoxinA, prabotulinumtoxinA, incobotulinumtoxinA) -> CH-13",
                "Clorpromazina, Tioridazina -> CH-19 (efectos corneales/pigmentarios sistémicos, p. 2749)",
                "Topiramato (glaucoma agudo de ángulo cerrado por derrame coroideo), Vigabatrina (constricción campimétrica permanente) -> CH-20 (p. 2748)",
                "Feniramina -> CH-43 (citada en p. 2744 solo en combinación con nafazolina)",
                "Anfotericina B, Miconazol -> CH-61 (CH-74 p. 2733 remite explícitamente a cap. 61)",
                "Trifluridina, Ganciclovir, Valganciclovir, Famciclovir, Foscarnet, Cidofovir -> CH-62 (CH-74 p. 2731 remite explícitamente a cap. 62)",
                "Rifabutina -> CH-65 (iridociclitis e hipopión con claritromicina o fluconazol, p. 2748)",
                "Cloroquina, Hidroxicloroquina, Atovacuona, Pirimetamina, Miltefosina -> CH-66/CH-67 (pp. 2728, 2734, 2748-2749 remiten a caps. 66 y 67)",
                "5-Fluorouracilo, Mitomicina, Cisplatino, Carmustina, Citarabina -> CH-70 (p. 2745 remite a cap. 70)",
                "Bevacizumab, Interferón α2b -> CH-72 (p. 2752 remite a cap. 72)",
                "Tamoxifeno -> CH-73 (maculopatía cristalina y cataratas, p. 2748); Isotretinoína -> CH-75 (disfunción grave de Meibomio, p. 2748)",
            ],
            "excluded_non_monograph_surgical_diagnostic_or_nutrients": [
                "Colorantes diagnósticos y medios de contraste: Fluoresceína, Fluorexón, Rosa de bengala, Verde de lisamina, Verde de indocianina, Azul tripán (pp. 2746, 2749-2750)",
                "Antisépticos quirúrgicos/extemporáneos: Povidona yodada 5%, Ácido hipocloroso, Polihexametileno biguanida, Clorhexidina tópica (pp. 2734, 2746)",
                "Dispositivos, gases y materiales quirúrgicos: Viscoelásticos (hialuronato, condroitín sulfato, HPMC), cianoacrilato, selladores de fibrina, aire, SF6, C3F8, aceite de silicona, perfluorocarbonos líquidos, trombina intraocular, NaCl hipertónico tópico (pp. 2746-2747, 2753)",
                "Lubricantes poliméricos/lágrimas artificiales y suplementos nutricionales AREDS/vitamina A (pp. 2752-2757)",
                "Benoxinato: citado de paso solo en combinación diagnóstica con fluoresceína (p. 2749)",
            ],
        },
        "deferred_cross_chapter_interactions": [
            "Rifabutina x Claritromicina o Fluconazol -> iridociclitis e hipopión en VIH/MAC (p. 2748) — pendiente PR CH-65",
            "Ecotiofato x Bloqueantes neuromusculares despolarizantes (succinilcolina) y mióticos — pendiente PR CH-12/CH-13",
            "Anestésicos despolarizantes en rotura del globo ocular (expulsión de contenido intraocular, p. 2752) — pendiente PR CH-13",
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
    (CHAPTERS_DIR / "CH-74.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-74 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers), {cov['interactions_count']} interactions, "
        f"{cov['patient_context_rules_count']} ctx, {cov['adverse_reactions_count']} adr, "
        f"{cov['therapeutic_alternatives_count']} alt. Action labels: {dict(action_label_counts)}. "
        f"Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
