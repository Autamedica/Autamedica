#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-72.audit.json), and idempotent SQL delta migration
(20261230147000_vademecum_ch72.sql) for Goodman & Gilman 14e, Chapter 72:
Anticuerpos, linfocitos T CAR y proteínas para tratar el cáncer (pp. 2652-2688).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters existing records from other chapters (updated = 0).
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
    / "20261230147000_vademecum_ch72.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch72_data_clinical import (  # noqa: E402
    ACTION_LABEL_SEVERITY_MAP,
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch72_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

PG_ADULT_DOSE_RE = re.compile(
    r"[0-9]+([.,][0-9]+)?\s*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|"
    r"inhalaciones|comprimidos|gotas?|tabletas|unidades)([^a-zA-Z]|$)",
    re.IGNORECASE,
)

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 72 (pp. 2652-2688, Anton Wellstein; "
    "Michael B. Atkins; con referencia cruzada a Cap. 38 pp. 1418-1419): inventario "
    "real congelado en 58 principios activos primarios nuevos (0 previos; 5 con dosis "
    "adulta numérica directa en Goodman 14e [Ipilimumab, Pembrolizumab, Ofatumumab, "
    "Alemtuzumab, Gemtuzumab ozogamicina], 39 con NULL en Goodman rellenados "
    "estrictamente desde etiquetas openFDA monoterapia con set_id/fecha verificados "
    "[Cetuximab, Panitumumab, Trastuzumab, Pertuzumab, Margetuximab, Bevacizumab, "
    "Ramucirumab, Ziv-aflibercept, Tremelimumab, Nivolumab, Cemiplimab, Dostarlimab, "
    "Atezolizumab, Durvalumab, Avelumab, Aldesleukina, Rituximab, Obinutuzumab, "
    "Tafasitamab, Naxitamab, Dinutuximab, Daratumumab, Isatuximab, Elotuzumab, "
    "Mogamulizumab, Blinatumomab, Amivantamab, Ado-trastuzumab emtansina, "
    "Fam-trastuzumab deruxtecán, Inotuzumab ozogamicina, Brentuximab vedotina, "
    "Belantamab mafodotina, Polatuzumab vedotina, Enfortumab vedotina, Sacituzumab "
    "govitecán, Tagraxofusp, Talimogén laherparepvec, Pegaspargasa, Asparaginasa de "
    "Erwinia chrysanthemi], y 14 bloqueados explícitamente en NULL preservando el "
    "dose gate intacto [Necitumumab, Olaratumab, Relatlimab, Moxetumomab pasudotox, "
    "Tositumomab y yodo-131 tositumomab, Ibritumomab tiuxetán, Tisagenlecleucel, "
    "Lisocabtagene maraleucel, Brexucabtagene autoleucel, Axicabtagene ciloleucel, "
    "Idecabtagene vicleucel, Sipuleucel-T, Lifileucel, L-Asparaginasa]), 8 familias "
    "nuevas, 54 interacciones clasificadas con las 6 etiquetas de acción #1431 "
    "(NO DAR 6 / EVITAR 26 / NO SIRVE 5 / AJUSTAR DOSIS 5 / SEPARAR HORARIOS 4 / "
    "VIGILAR 8) sin duplicar pares ni crear stubs, 22 reglas de contexto, 20 RAM y "
    "12 alternativas terapéuticas justificadas. Todo queda en pending_clinical_approval "
    "(0 publicaciones, 0 escrituras en qx)."
)

FDA_SOURCES_CH72 = [
    ("DRG-CETUXIMAB", "Cetuximab", "ERBITUX", "8bc6397e-4bd8-4d37-a007-a327e4da34d9", "2026-04-16", "pp. 2658-2659"),
    ("DRG-PANITUMUMAB", "Panitumumab", "Vectibix", "e0fa4bca-f245-4d92-ae29-b0c630a315c2", "2026-06-23", "pp. 2659-2660"),
    ("DRG-TRASTUZUMAB", "Trastuzumab", "Herceptin", "492dbdb2-077e-4064-bff3-372d6af0a7a2", "2026-11-13", "pp. 2660-2661"),
    ("DRG-PERTUZUMAB", "Pertuzumab", "PERJETA", "17f85d17-ab71-4f5b-9fe3-0b8c822f69ff", "2026-04-30", "p. 2661"),
    ("DRG-MARGETUXIMAB", "Margetuximab", "MARGENZA", "e97a5872-eabf-463b-8f4c-5b5aed9c7bf0", "2026-12-03", "p. 2661"),
    ("DRG-BEVACIZUMAB", "Bevacizumab", "Avastin", "939b5d1f-9fb2-4499-80ef-0607aa6b114e", "2026-10-06", "pp. 2662-2664"),
    ("DRG-RAMUCIRUMAB", "Ramucirumab", "CYRAMZA", "c6080942-dee6-423e-b688-1272c2ae90d4", "2026-06-09", "p. 2664"),
    ("DRG-ZIV-AFLIBERCEPT", "Ziv-aflibercept", "ZALTRAP", "f6725df6-50ee-4b0a-b900-d02ba634395d", "2026-12-07", "p. 2664"),
    ("DRG-TREMELIMUMAB", "Tremelimumab", "IMJUDO", "6690679c-be2f-4588-a2e4-89fff74dd6be", "2026-08-31", "p. 2668"),
    ("DRG-NIVOLUMAB", "Nivolumab", "OPDIVO", "f570b9c4-6846-4de2-abfa-4d0a4ae4e394", "2026-08-12", "p. 2668"),
    ("DRG-CEMIPLIMAB", "Cemiplimab", "LIBTAYO", "4347ae1f-d397-4f18-8b70-03897e1c054a", "2026-08-31", "p. 2669"),
    ("DRG-DOSTARLIMAB", "Dostarlimab", "Jemperli", "095eab9f-545a-4f12-bfb7-19477fb901a5", "2026-10-19", "p. 2669"),
    ("DRG-ATEZOLIZUMAB", "Atezolizumab", "TECENTRIQ", "6fa682c9-a312-4932-9831-f286908660ee", "2026-11-13", "pp. 2669-2670"),
    ("DRG-DURVALUMAB", "Durvalumab", "IMFINZI", "8baba4ea-2855-42fa-9bd9-5a7548d4cec3", "2026-11-13", "p. 2670"),
    ("DRG-AVELUMAB", "Avelumab", "BAVENCIO", "5cd725a1-2fa4-408a-a651-57a7b84b2118", "2026-09-22", "p. 2670"),
    ("DRG-ALDESLEUKINA", "Aldesleukina", "PROLEUKIN", "f3c516ad-d405-4fbe-af6a-962080dbfa7d", "2024-12-20", "pp. 2671-2672"),
    ("DRG-RITUXIMAB", "Rituximab", "Rituxan", "b172773b-3905-4a1c-ad95-bab4b6126563", "2026-11-13", "pp. 2673-2674 (Goodman solo cita tope día 1 ≤50 mg/m² en LLC con alta carga tumoral, sin régimen estándar completo)"),
    ("DRG-OBINUTUZUMAB", "Obinutuzumab", "Gazyva", "df12ceb2-5b4b-4ab5-a317-2a36bf2a3cda", "2026-12-11", "p. 2674"),
    ("DRG-TAFASITAMAB", "Tafasitamab", "MONJUVI", "ec13ac6b-bfde-4e84-907a-83bd69584d95", "2026-02-02", "p. 2675"),
    ("DRG-NAXITAMAB", "Naxitamab", "DANYELZA", "b0f5ee96-369f-4cb9-a783-3bfa70fe8f90", "2026-08-07", "p. 2675"),
    ("DRG-DINUTUXIMAB", "Dinutuximab", "Unituxin", "d66bdf0d-9d65-45de-ae5b-a58617c27492", "2026-07-06", "p. 2675"),
    ("DRG-DARATUMUMAB", "Daratumumab", "DARZALEX", "a4d0efe9-5e54-467e-9eb4-56fa7d53b60b", "2026-11-10", "p. 2675"),
    ("DRG-ISATUXIMAB", "Isatuximab", "Sarclisa", "a0473462-6f9d-4eca-a5bf-8620aea68e8a", "2026-07-07", "p. 2675"),
    ("DRG-ELOTUZUMAB", "Elotuzumab", "EMPLICITI", "80686b7e-f6f4-4154-b5c0-c846425e2d91", "2022-03-22", "p. 2675"),
    ("DRG-MOGAMULIZUMAB", "Mogamulizumab", "POTELIGEO", "e53960ab-42a1-40d1-9c7d-eb013fe7f18f", "2026-03-02", "p. 2675"),
    ("DRG-BLINATUMOMAB", "Blinatumomab", "BLINCYTO", "38b482a8-960b-4591-9857-5031ecb830aa", "2026-04-14", "p. 2676"),
    ("DRG-AMIVANTAMAB", "Amivantamab", "Rybrevant", "1466c070-9f97-4fa4-a955-6a6b59981fb8", "2025-11-11", "p. 2676"),
    ("DRG-ADO-TRASTUZUMAB-EMTANSINA", "Ado-trastuzumab emtansina", "KADCYLA", "23f3c1f4-0fc8-4804-a9e3-04cf25dd302e", "2026-10-15", "pp. 2677-2678"),
    ("DRG-FAM-TRASTUZUMAB-DERUXTECAN", "Fam-trastuzumab deruxtecán", "Enhertu", "7e67e73e-ddf4-4e4d-8b50-09d7514910b6", "2026-05-15", "p. 2678"),
    ("DRG-INOTUZUMAB-OZOGAMICINA", "Inotuzumab ozogamicina", "Besponsa", "cc7014b1-c775-411d-b374-8113248b4077", "2026-02-06", "p. 2678"),
    ("DRG-BRENTUXIMAB-VEDOTINA", "Brentuximab vedotina", "ADCETRIS", "3904f8dd-1aef-3490-e48f-bd55f32ed67f", "2025-11-11", "p. 2678"),
    ("DRG-BELANTAMAB-MAFODOTINA", "Belantamab mafodotina", "Blenrep", "aef7c34c-fef8-407c-99c0-a68aded53c60", "2025-10-23", "p. 2678"),
    ("DRG-POLATUZUMAB-VEDOTINA", "Polatuzumab vedotina", "POLIVY", "20a16ab2-f338-4abb-9dcd-254bd949a2bc", "2026-08-24", "p. 2678"),
    ("DRG-ENFORTUMAB-VEDOTINA", "Enfortumab vedotina", "PADCEV", "b5631d3e-4604-4363-8f20-11dfc5a4a8ed", "2026-08-04", "p. 2678"),
    ("DRG-SACITUZUMAB-GOVITECAN", "Sacituzumab govitecán", "TRODELVY", "57a597d2-03f0-472e-b148-016d7169169d", "2026-12-09", "pp. 2678-2679"),
    ("DRG-TAGRAXOFUSP", "Tagraxofusp", "Elzonris", "80eb1080-fe20-4af0-b2a5-a67999923fa8", "2024-12-09", "p. 2679"),
    ("DRG-TALIMOGEN-LAHERPAREVEC", "Talimogén laherparepvec", "Imlygic", "64ffb680-ea8c-42fc-9649-9e8c0eb77ddb", "2024-11-29", "pp. 2681-2682"),
    ("DRG-PEGASPARGASA", "Pegaspargasa", "ONCASPAR", "ac7b6a6f-6ddb-48c6-8088-d8a8e3fea6ce", "2026-11-27", "p. 2682"),
    ("DRG-ASPARAGINASA-ERWINIA", "Asparaginasa de Erwinia chrysanthemi", "Rylaze", "857e53aa-1098-4dad-b654-0276cdd43e03", "2025-07-01", "p. 2682"),
]

BLOCKED_NULL_CH72 = [
    {
        "drug_id": "DRG-NECITUMUMAB",
        "inn_es": "Necitumumab",
        "goodman_pages": "pp. 2657-2658, 2660, 2683",
        "reason": "Sin dosis numérica adulta en Goodman 14e; discontinuado comercialmente en EE. UU. (HTTP 404 openFDA / 0 DailyMed). Bloqueado en NULL.",
    },
    {
        "drug_id": "DRG-OLARATUMAB",
        "inn_es": "Olaratumab",
        "goodman_pages": "pp. 2661-2662, 2683",
        "reason": "Sin dosis numérica adulta en Goodman 14e; retirado del mercado tras ensayo fase III ANNOUNCE (HTTP 404 openFDA / 0 DailyMed). Bloqueado en NULL.",
    },
    {
        "drug_id": "DRG-RELATLIMAB",
        "inn_es": "Relatlimab",
        "goodman_pages": "pp. 2667, 2670",
        "reason": "Sin dosis numérica en Goodman 14e; en openFDA solo existe combinación fija con nivolumab (OPDUALAG, set_id b22c9d83-3256-4e17-85f7-f331a504adc6), sin etiqueta monoterapia. Bloqueado en NULL.",
    },
    {
        "drug_id": "DRG-MOXETUMOMAB-PASUDOTOX",
        "inn_es": "Moxetumomab pasudotox",
        "goodman_pages": "p. 2679",
        "reason": "Sin dosis numérica en Goodman 14e; retirado comercialmente en EE. UU. (2023), HTTP 404 openFDA (solo SPL archivado de 2020 en DailyMed 8ddffb08-aab1-41f5-bbc6-09457e4e80ca). Bloqueado en NULL.",
    },
    {
        "drug_id": "DRG-TOSITUMOMAB-I131",
        "inn_es": "Tositumomab y yodo-131 tositumomab",
        "goodman_pages": "p. 2679",
        "reason": "Sin dosis numérica en Goodman 14e; radioinmunoconjugado discontinuado (HTTP 404 openFDA / 0 DailyMed). Bloqueado en NULL.",
    },
    {
        "drug_id": "DRG-IBRITUMOMAB-TIUXETAN",
        "inn_es": "Ibritumomab tiuxetán",
        "goodman_pages": "p. 2679",
        "reason": "Sin dosis numérica en Goodman 14e; la etiqueta openFDA (Zevalin, set_id 25d367dc-da65-44c9-a844-1bf15339c285, 2023-04-25) dosifica por radiactividad en mCi/kg (0.4 mCi/kg / 14.8 MBq/kg), unidad radiactiva fuera de la puerta numérica estándar ACTUAL_ADULT_DOSE_RE. Bloqueado en NULL sin falsear con dosis de rituximab.",
    },
    {
        "drug_id": "DRG-TISAGENLECLEUCEL",
        "inn_es": "Tisagenlecleucel",
        "goodman_pages": "pp. 2655, 2680-2681",
        "reason": "Sin dosis numérica en Goodman 14e; terapia celular T CAR autóloga dosificada por recuento de células T viables CAR+ (DailyMed Kymriah, aad3ba54-dfd3-4cb3-9e2b-c5ef89559189), unidad celular fuera de ACTUAL_ADULT_DOSE_RE. Dose gate intacto.",
    },
    {
        "drug_id": "DRG-LISOCABTAGENE-MARALEUCEL",
        "inn_es": "Lisocabtagene maraleucel",
        "goodman_pages": "p. 2681",
        "reason": "Sin dosis numérica en Goodman 14e; terapia celular T CAR autóloga dosificada por recuento de células T viables CAR+ (DailyMed Breyanzi, 594bb413-af3b-4b97-afb3-bfe2b174f2ed), unidad celular fuera de ACTUAL_ADULT_DOSE_RE. Dose gate intacto.",
    },
    {
        "drug_id": "DRG-BREXUCABTAGENE-AUTOLEUCEL",
        "inn_es": "Brexucabtagene autoleucel",
        "goodman_pages": "p. 2681",
        "reason": "Sin dosis numérica en Goodman 14e; terapia celular T CAR autóloga dosificada por recuento de células T viables CAR+ (openFDA Tecartus, a16108c2-7ca7-45af-965e-54bda4713022, 2026-06-16), unidad celular fuera de ACTUAL_ADULT_DOSE_RE. Dose gate intacto.",
    },
    {
        "drug_id": "DRG-AXICABTAGENE-CILOLEUCEL",
        "inn_es": "Axicabtagene ciloleucel",
        "goodman_pages": "p. 2681",
        "reason": "Sin dosis numérica en Goodman 14e; terapia celular T CAR autóloga dosificada por recuento de células T viables CAR+ (openFDA Yescarta, 9b70606e-b99c-4272-a0f1-b5523cce0c59, 2026-08-06), unidad celular fuera de ACTUAL_ADULT_DOSE_RE. Dose gate intacto.",
    },
    {
        "drug_id": "DRG-IDECABTAGENE-VICLEUCEL",
        "inn_es": "Idecabtagene vicleucel",
        "goodman_pages": "p. 2681",
        "reason": "Sin dosis numérica en Goodman 14e; terapia celular T CAR anti-BCMA dosificada por recuento de células T viables CAR+ (openFDA Abecma, b90c1fe7-f5cc-464e-958a-af36e9c26d7c, 2025-11-25), unidad celular fuera de ACTUAL_ADULT_DOSE_RE. Dose gate intacto.",
    },
    {
        "drug_id": "DRG-SIPULEUCEL-T",
        "inn_es": "Sipuleucel-T",
        "goodman_pages": "p. 2681",
        "reason": "Sin dosis numérica en Goodman 14e; inmunoterapia celular autóloga dosificada por recuento de células CD54+ activadas (openFDA Provenge, 8309b497-5d4e-4408-ac0c-2452c11c8a35, 2025-10-03), unidad celular fuera de ACTUAL_ADULT_DOSE_RE. Dose gate intacto.",
    },
    {
        "drug_id": "DRG-LIFILEUCEL",
        "inn_es": "Lifileucel",
        "goodman_pages": "p. 2681",
        "reason": "Sin dosis numérica en Goodman 14e; linfocitos TIL autólogos dosificados por recuento de células viables (7.5-72 × 10^9 células; openFDA Amtagvi, 4121bd3f-2d6e-3bdd-e063-6294a90a3088, 2025-10-14), unidad celular fuera de ACTUAL_ADULT_DOSE_RE. Dose gate intacto.",
    },
    {
        "drug_id": "DRG-ASPARAGINASA",
        "inn_es": "L-Asparaginasa",
        "goodman_pages": "p. 2682",
        "reason": "L-asparaginasa nativa de E. coli sin dosis numérica en Goodman 14e; discontinuada en EE. UU. (Elspar), HTTP 404 en openFDA y sin etiqueta activa en DailyMed. Bloqueada en NULL.",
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


def _write_ch72_migration(ch72_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH72)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261230147000_vademecum_ch72.sql",
        "-- Ref: #1470 (Vademécum Nivel 2 — completar CH-72 anticuerpos monoclonales",
        "--      y terapias celulares oncológicas)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 72 (pp. 2652-2688),",
        "--         con relleno exclusivo de NULL adulto vía openFDA (set_id/fecha).",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing published baseline (299 replay / 604 qx) remains untouched.",
        "--   * 14 blocked molecules (withdrawn/discontinued, combo-only, mCi/kg radioisotope,",
        "--     and viable-cell-count cellular therapies) keep guardia_adult_dosing = NULL",
        "--     and dosing_source = NULL (dose gate intact).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 0) Capture pre-existing approved_published baseline (299 in clean replay, 604 in qx).",
        "DO $capture_pub_baseline$",
        "DECLARE",
        "    v_pub_before int;",
        "BEGIN",
        "    SELECT count(*) INTO v_pub_before",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE publication_status = 'approved_published';",
        "    IF v_pub_before NOT IN (299, 604) THEN",
        "        RAISE EXCEPTION 'CH-72 migration unexpected approved_published baseline before insert (expected 299 replay or 604 qx, got %)', v_pub_before;",
        "    END IF;",
        "    PERFORM set_config('autamedica.ch72_pub_before', v_pub_before::text, true);",
        "END $capture_pub_baseline$;",
        "",
        "-- 1) Update CH-72 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch72_unit),
        "",
        "-- 2) Insert 8 new CH-72 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend(["", "-- 3) Insert 58 new CH-72 active ingredients (5 Goodman 14e, 39 FDA label, 14 blocked NULL)."])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend(["", "-- 4) Insert 54 new CH-72 interactions (#1431 6 action labels, pending_clinical_approval)."])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", "-- 5) Insert 22 new CH-72 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", "-- 6) Insert 20 new CH-72 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", "-- 7) Insert 12 new CH-72 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch72$",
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
        "    FROM public.vademecum_chapters WHERE id = 'CH-72';",
        "",
        "    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        "       OR v_ch_drugs <> 58 OR v_ch_ints <> 54 OR v_ch_ctx <> 22 OR v_ch_adr <> 20 OR v_ch_alt <> 12 THEN",
        "        RAISE EXCEPTION 'CH-72 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    v_pub_before := current_setting('autamedica.ch72_pub_before')::int;",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> v_pub_before OR v_pub_total NOT IN (299, 604) THEN",
        "        RAISE EXCEPTION 'CH-72 migration must publish 0 rows (expected unchanged baseline % [299 replay / 604 qx], got %)', v_pub_before, v_pub_total;",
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
        "    IF v_new_pend <> 58 OR v_new_goodman <> 5 OR v_new_fda <> 39 OR v_new_blocked <> 14 THEN",
        "        RAISE EXCEPTION 'CH-72 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        "    ) <> 14 THEN",
        "        RAISE EXCEPTION 'CH-72 blocked drugs must keep NULL dosing and stay pending';",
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
        "    IF v_new_fams_pend <> 8 OR v_new_ints_pend <> 54 OR v_new_ctx_pend <> 22 OR v_new_adr_pend <> 20 OR v_new_alt_pend <> 12 THEN",
        "        RAISE EXCEPTION 'CH-72 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch72$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-72",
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
                f"CH-72 merge mutated pre-existing rows in {tbl}: updated={st['updated']}"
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
        print(f"CH-72 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Verify every non-NULL new drug satisfies both Python and PostgreSQL numeric dosing gates
    for d in INGREDIENTS:
        dose = d.get("guardia_adult_dosing")
        if dose is not None:
            if not vv.has_actual_adult_dose(dose) or not PG_ADULT_DOSE_RE.search(dose):
                print(f"CH-72 DOSE GATE FAILURE: {d['id']} fails numeric dose regex: {dose}", file=sys.stderr)
                return 1

    # Verify every CH-72 interaction carries a valid #1431 action label + mapping
    action_label_counts: Counter[str] = Counter()
    for it in INTERACTIONS:
        prefix = it["action_now"].split(" — ", 1)[0]
        if prefix not in ACTION_LABEL_SEVERITY_MAP:
            print(f"CH-72 ACTION LABEL FAILURE: {it['id']} -> {it['action_now']}", file=sys.stderr)
            return 1
        if it["severity_tier"] != ACTION_LABEL_SEVERITY_MAP[prefix]:
            print(f"CH-72 SEVERITY MAPPING FAILURE: {it['id']} -> {prefix} vs {it['severity_tier']}", file=sys.stderr)
            return 1
        action_label_counts[prefix] += 1

    # Verify zero orphan target families across covered numeric-dose drugs + triggers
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
        print(f"CH-72 ORPHAN TARGET FAMILIES: {orphan}", file=sys.stderr)
        return 1

    _build_seed_and_inventory(
        inventory, families, ingredients, interactions,
        context_rules, adrs, alternatives, presentations, patient_faq,
    )

    ch72_unit = next(u for u in inventory["units"] if u["id"] == "CH-72")
    _write_ch72_migration(ch72_unit)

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
        "issue_ref": "#1470",
        "action_label_classification_1431": {
            "mapping_to_severity_tier": ACTION_LABEL_SEVERITY_MAP,
            "counts_ch72": dict(action_label_counts),
            "rule": "Cada interacción lleva la etiqueta de acción médica + condición en una misma línea al inicio de action_now.",
        },
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 72: Anticuerpos, linfocitos T CAR y proteínas para tratar el cáncer",
            "authors": "Anton Wellstein; Michael B. Atkins",
            "pages_pdf": "2652-2688",
            "page_count": 37,
            "cross_chapter_pages_consulted": [1418, 1419],
            "page_allocation_note": (
                "De las 37 páginas PDF: introducción y nomenclatura de mAb/Cuadro 72-1/abreviaturas "
                "(pp. 2652-2657), Sec. I inhibidores de EGFR/HER2/PDGFRα (pp. 2657-2662), Sec. II "
                "antiangiogénicos VEGF/VEGFR (pp. 2662-2664), Sec. III checkpoint inmune CTLA-4/PD-1/PD-L1/LAG3 "
                "e IL-2 (pp. 2665-2672), Sec. IV mAb citolíticos de superficie y biespecíficos (pp. 2672-2676), "
                "Sec. V ADC, inmunotoxinas y radioinmunoconjugados (pp. 2677-2679), Sec. VI linfocitos T CAR, "
                "terapias celulares y T-VEC (pp. 2679-2682), Sec. VII factores estimulantes y asparaginasa (p. 2682), "
                "cuadro resumen de fármacos (pp. 2682-2685) y bibliografía (pp. 2685-2688)."
            ),
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 19,
                "interactions": 24,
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
            "new_added_ch72": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch72": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-72"),
                "active_ingredients": ch72_unit["drugs_extracted"],
                "interactions": ch72_unit["interactions_count"],
                "patient_context_rules": ch72_unit["context_rules_count"],
                "adverse_reactions": ch72_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch72_unit["alternatives_count"],
            },
        },
        "dosing_breakdown_new_58": {
            "goodman_14e_numeric": [
                {
                    "drug_id": d["id"],
                    "inn_es": d["inn_es"],
                    "source_pages": d["source_pages"],
                }
                for d in INGREDIENTS
                if d["dosing_source"] == "Goodman 14e"
            ],
            "fda_label_for_goodman_null": [
                {
                    "drug_id": did,
                    "inn_es": inn,
                    "label_drug": brand,
                    "product_type": "HUMAN PRESCRIPTION DRUG",
                    "set_id": sid,
                    "published_date": pub_date,
                    "goodman_pages_without_numeric_adult_regimen": pages_note,
                    "source_url": f"https://api.fda.gov/drug/label.json?search=set_id:{sid}",
                }
                for did, inn, brand, sid, pub_date, pages_note in FDA_SOURCES_CH72
            ],
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH72,
        },
        "excluded_or_cross_chapter_compounds": {
            "other_primary_chapters_deferred": [
                "Ranibizumab, Brolucizumab y Aflibercept intravítreo oftálmico -> CH-74 (remitidos explícitamente al Cap. 74 en p. 2663; aquí se modela Ziv-aflibercept IV oncológico, p. 2664)",
                "Tocilizumab (anti-IL-6R para CRS) e Interferón-α -> CH-38/CH-39 (remitidos explícitamente a Caps. 38 y 39 en pp. 2663, 2671, 2681)",
                "Eritropoyetina, G-CSF y GM-CSF -> CH-45 (remitidos explícitamente al Cap. 45 en p. 2682)",
                "Doxorrubicina, cisplatino, carboplatino, oxaliplatino, 5-FU, irinotecán, paclitaxel, docetaxel, etopósido, bendamustina, gemcitabina, fludarabina -> CH-70 (remitidos al Cap. 70)",
                "Lapatinib, neratinib, tucatinib, imatinib, axitinib, cabozantinib, lenvatinib, pazopanib, sorafenib, sunitinib, tivozanib, lenalidomida, bortezomib, cobimetinib, vemurafenib, belzutifán -> CH-71 (remitidos al Cap. 71)",
            ],
            "excluded_experimental_or_non_monograph": [
                "Dianas en investigación sin fármaco aprobado citado en Cap. 72: TIM3, TIGIT, CAR-T anti-NY-ESO-1, CAR-T anti-CD22 en ensayo clínico, vacunas de mRNA personalizadas contra neoantígenos y trasplante fecal de microbioma (pp. 2670-2671, 2680-2681).",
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
    (CHAPTERS_DIR / "CH-72.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-72 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers), covered_ids={len(covered_ids)}, "
        f"{cov['interactions_count']} interactions, {cov['patient_context_rules_count']} ctx, "
        f"{cov['adverse_reactions_count']} adr, {cov['therapeutic_alternatives_count']} alt. "
        f"Action labels: {dict(action_label_counts)}. Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
