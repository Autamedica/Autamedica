#!/usr/bin/env python3
"""
Execute verified extraction, incremental merge, deterministic JSON/MD/seed export,
rich audit trail (chapters/CH-29.audit.json), and idempotent SQL delta migration
(20261228135500_vademecum_ch29.sql) for Goodman & Gilman 14e, Chapter 29:
Fármacos que afectan la función excretora renal (pp. 1028-1081).

Governance & phone execution rules:
- Imports only pure validation/formatting helpers from validate_vademecum.py
  (does NOT invoke run_negative_schema_tests() or unittest).
- Never alters existing CH-29 records (2 families, 5 published drugs:
  DRG-FUROSEMIDA, DRG-HIDROCLOROTIAZIDA, DRG-ESPIRONOLACTONA, DRG-EPLERENONA,
  DRG-CLORURO-POTASIO; 14 interactions; 4 context rules; 5 ADRs; 1 alternative)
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
    / "20261228135500_vademecum_ch29.sql"
)

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import merge_chapter  # noqa: E402
import validate_vademecum as vv  # noqa: E402
from ch29_data_clinical import (  # noqa: E402
    ADVERSE_REACTIONS,
    CONTEXT_RULES,
    INTERACTIONS,
    THERAPEUTIC_ALTERNATIVES,
)
from ch29_data_drugs import FAMILIES, INGREDIENTS  # noqa: E402

merge_chapter.DATA_DIR = DATA_DIR
merge_chapter.TABLES_DIR = TABLES_DIR
merge_chapter.CHAPTERS_DIR = CHAPTERS_DIR
merge_chapter.INVENTORY_JSON = INVENTORY_JSON

VALIDATION_NOTES = (
    "Extracción completa verificada de Cap. 29 (pp. 1028-1081, Edwin K. Jackson; Ap. I pp. 2899, 2910; "
    "Cap. 20 p. 717; Cap. 32 pp. 1172-1175, 1192-1193; Cap. 33 pp. 1217-1219, 1233; Cap. 74 pp. 2738-2739): "
    "inventario real congelado en 36 principios activos primarios (5 previos sin modificar publicados "
    "[DRG-FUROSEMIDA, DRG-HIDROCLOROTIAZIDA, DRG-ESPIRONOLACTONA, DRG-EPLERENONA, DRG-CLORURO-POTASIO]; "
    "+ 31 nuevos: 7 con dosis adulta numérica en Goodman 14e [DRG-BUMETANIDA, DRG-TORSEMIDA, DRG-CLORTALIDONA, "
    "DRG-AMILORIDA, DRG-TRIAMTERENO, DRG-FINERENONA, DRG-DESMOPRESINA], 11 con NULL en Goodman rellenados "
    "estrictamente desde openFDA monofármaco humano con setid/fecha [DRG-ACETAZOLAMIDA, DRG-DICLORFENAMIDA, "
    "DRG-METAZOLAMIDA, DRG-MANITOL, DRG-ACIDO-ETACRINICO, DRG-CLOROTIAZIDA, DRG-INDAPAMIDA, DRG-METOLAZONA, "
    "DRG-PAMABROM, DRG-VASOPRESINA, DRG-TOLVAPTAN], y 13 bloqueados explícitamente en NULL "
    "[DRG-GLICERINA, DRG-ISOSORBIDA-OSMOTICA, DRG-UREA, DRG-AZOSEMIDA, DRG-PIRETANIDA, DRG-BENDROFLUMETIAZIDA, "
    "DRG-METICLOTIAZIDA, DRG-CANRENONA, DRG-CANRENOATO-POTASIO, DRG-NESIRITIDA, DRG-CARPERITIDA, "
    "DRG-LIPRESINA, DRG-CONIVAPTAN] sin pauta adulta completa en Goodman ni etiqueta monofármaco humana en openFDA/DailyMed), "
    "7 familias (2 previas + 5 nuevas: FAM-INHIBIDORES-ANHIDRASA-CARBONICA, FAM-DIURETICOS-OSMOTICOS, "
    "FAM-PEPTIDOS-NATRIURETICOS, FAM-AGONISTAS-VASOPRESINA, FAM-ANTAGONISTAS-VASOPRESINA), "
    "86 interacciones (14 previas + 72 nuevas sin duplicar ninguno de los pares previos ni usar stubs de otros capítulos), "
    "30 reglas de contexto (4 previas + 26 nuevas), 21 RAM (5 previas + 16 nuevas) y 13 alternativas terapéuticas "
    "(1 previa + 12 nuevas). Todo lo nuevo queda en pending_clinical_approval (0 publicaciones, 0 escrituras en qx)."
)

FDA_SOURCES_CH29 = [
    {
        "drug_id": "DRG-ACETAZOLAMIDA",
        "inn_es": "Acetazolamida",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1038-1040, 1074-1075; Cap. 20 p. 717; Cap. 74 pp. 2738-2739",
        "label_drug": "Acetazolamide oral",
        "set_id": "0913db35-3f08-4d82-8394-486bd9a487c4",
        "published_date": "2026-11-04",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:0913db35-3f08-4d82-8394-486bd9a487c4",
    },
    {
        "drug_id": "DRG-DICLORFENAMIDA",
        "inn_es": "Diclorfenamida",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1038-1040, 1075",
        "label_drug": "ORMALVI (dichlorphenamide)",
        "set_id": "3989e220-6502-449b-be39-e2689acce08c",
        "published_date": "2026-12-07",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:3989e220-6502-449b-be39-e2689acce08c",
    },
    {
        "drug_id": "DRG-METAZOLAMIDA",
        "inn_es": "Metazolamida",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1038-1040; Cap. 74 pp. 2738-2739 (cita comprimidos de 25 y 50 mg sin posología)",
        "label_drug": "Methazolamide",
        "set_id": "1698aa2d-a962-4bcc-8646-4fff532b645b",
        "published_date": "2026-03-27",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:1698aa2d-a962-4bcc-8646-4fff532b645b",
    },
    {
        "drug_id": "DRG-MANITOL",
        "inn_es": "Manitol",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1040-1042, 1075; Cap. 74 p. 2739",
        "label_drug": "Mannitol Injection IV",
        "set_id": "430669d7-9ad1-9a04-e063-6394a90ababb",
        "published_date": "2025-11-07",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:430669d7-9ad1-9a04-e063-6394a90ababb",
    },
    {
        "drug_id": "DRG-ACIDO-ETACRINICO",
        "inn_es": "Ácido etacrínico",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1042-1046, 1075; Cap. 33 p. 1219",
        "set_ids": [
            {
                "route": "oral",
                "label_drug": "Ethacrynic Acid oral",
                "set_id": "c0b17629-7e4a-4c9c-9577-4f7904564628",
                "published_date": "2026-07-06",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:c0b17629-7e4a-4c9c-9577-4f7904564628",
            },
            {
                "route": "IV",
                "label_drug": "Ethacrynate Sodium IV",
                "set_id": "3313ed5d-7991-408f-872b-d5a701aa6d83",
                "published_date": "2026-08-21",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:3313ed5d-7991-408f-872b-d5a701aa6d83",
            },
        ],
    },
    {
        "drug_id": "DRG-CLOROTIAZIDA",
        "inn_es": "Clorotiazida",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1046-1048, 1075; Cap. 32 p. 1172",
        "set_ids": [
            {
                "route": "oral",
                "label_drug": "DIURIL oral",
                "set_id": "bd936e35-1af8-42da-bcc0-f22489d68574",
                "published_date": "2021-11-01",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:bd936e35-1af8-42da-bcc0-f22489d68574",
            },
            {
                "route": "IV",
                "label_drug": "Chlorothiazide Sodium IV",
                "set_id": "82dd0bdd-e6bd-48ea-8f58-c8bf71bbfe2c",
                "published_date": "2026-08-04",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:82dd0bdd-e6bd-48ea-8f58-c8bf71bbfe2c",
            },
        ],
    },
    {
        "drug_id": "DRG-INDAPAMIDA",
        "inn_es": "Indapamida",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1046-1048, 1075; Cap. 32 pp. 1172, 1192; Cap. 33 p. 1233",
        "label_drug": "Indapamide oral",
        "set_id": "59cd3331-7afe-432a-8b50-39533fd5f392",
        "published_date": "2026-05-13",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:59cd3331-7afe-432a-8b50-39533fd5f392",
    },
    {
        "drug_id": "DRG-METOLAZONA",
        "inn_es": "Metolazona",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1037, 1046-1048, 1059, 1075; Cap. 32 pp. 1173, 1192-1193; Cap. 33 pp. 1219, 1233",
        "label_drug": "Metolazone Tablets",
        "set_id": "1a8c38aa-362e-6bcc-e063-6294a90a1e05",
        "published_date": "2026-02-11",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:1a8c38aa-362e-6bcc-e063-6294a90a1e05",
    },
    {
        "drug_id": "DRG-PAMABROM",
        "inn_es": "Pamabrom",
        "goodman_pages_without_numeric_adult_regimen": "p. 1056 (citado en diuréticos menores sin esquema numérico)",
        "label_drug": "Pamprin Bloat OTC (pamabrom 50 mg)",
        "set_id": "42f1846d-2d57-5221-e063-6394a90a3a9f",
        "published_date": "2025-12-31",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:42f1846d-2d57-5221-e063-6394a90a3a9f",
    },
    {
        "drug_id": "DRG-VASOPRESINA",
        "inn_es": "Vasopresina",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1060-1073, 1076 (remite a combinación norepinefrina + vasopresina sin pauta numérica)",
        "label_drug": "Vasopressin Injection",
        "set_id": "386a8e67-1f18-6513-e063-6294a90a5ffe",
        "published_date": "2025-12-18",
        "source_url": "https://api.fda.gov/drug/label.json?search=set_id:386a8e67-1f18-6513-e063-6294a90a5ffe",
    },
    {
        "drug_id": "DRG-TOLVAPTAN",
        "inn_es": "Tolvaptán",
        "goodman_pages_without_numeric_adult_regimen": "pp. 1070-1071, 1074, 1076 (indica inicio hospitalario y límite 30 días sin dosis numérica)",
        "set_ids": [
            {
                "indication": "Hyponatremia",
                "label_drug": "Tolvaptan",
                "set_id": "5b14ba2b-9f80-41d6-9613-f16d3cf37d25",
                "published_date": "2026-08-05",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:5b14ba2b-9f80-41d6-9613-f16d3cf37d25",
            },
            {
                "indication": "ADPKD",
                "label_drug": "Jynarque",
                "set_id": "3febc0a1-9e5a-4ce0-843d-210f21d862c4",
                "published_date": "2026-09-30",
                "source_url": "https://api.fda.gov/drug/label.json?search=set_id:3febc0a1-9e5a-4ce0-843d-210f21d862c4",
            },
        ],
    },
]

BLOCKED_NULL_CH29 = [
    {
        "drug_id": "DRG-GLICERINA",
        "inn_es": "Glicerina (diurético osmótico)",
        "goodman_pages": "pp. 1040-1042; Cap. 74 p. 2739",
        "reason": "Goodman 14e menciona uso oral previo a cirugía oftálmica sin posología numérica; sin etiqueta sistémica monofármaco como diurético osmótico en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-ISOSORBIDA-OSMOTICA",
        "inn_es": "Isosorbida (diurético osmótico)",
        "goodman_pages": "p. 1041",
        "reason": "Goodman 14e la cita brevemente como diurético osmótico oral sin pauta numérica (no confundir con dinitrato/mononitrato de isosorbida CH-31); 0 etiquetas como diurético osmótico en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-UREA",
        "inn_es": "Urea (diurético osmótico)",
        "goodman_pages": "pp. 1041-1042",
        "reason": "Goodman 14e no incluye esquema adulto numérico sistémico de urea IV/oral para diuresis/hiponatremia; openFDA/DailyMed solo arroja cremas/preparados tópicos queratolíticos.",
    },
    {
        "drug_id": "DRG-AZOSEMIDA",
        "inn_es": "Azosemida",
        "goodman_pages": "pp. 1042-1043",
        "reason": "Diurético de asa citado en Cuadro 29-4 (disponibilidad fuera de EE.UU., p. 1043) sin posología numérica en Goodman 14e ni registro en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-PIRETANIDA",
        "inn_es": "Piretanida",
        "goodman_pages": "pp. 1042-1043",
        "reason": "Diurético de asa citado únicamente por disponibilidad fuera de EE.UU. (p. 1043) sin posología numérica en Goodman 14e ni registro en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-BENDROFLUMETIAZIDA",
        "inn_es": "Bendroflumetiazida",
        "goodman_pages": "pp. 1046-1048",
        "reason": "Sin dosis adulta en Goodman 14e; en openFDA/DailyMed solo figura en combinación fija Nadolol + Bendroflumetiazida (no se extrapola dosis desde combinaciones fijas).",
    },
    {
        "drug_id": "DRG-METICLOTIAZIDA",
        "inn_es": "Meticlotiazida",
        "goodman_pages": "pp. 1046, 1075",
        "reason": "Citada en Cuadro 29-5 y resumen terapéutico sin posología numérica adulta en Goodman 14e; 0 etiquetas monofármaco activas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-CANRENONA",
        "inn_es": "Canrenona",
        "goodman_pages": "pp. 1050, 1052-1053; Ap. I p. 2910",
        "reason": "Metabolito activo de espironolactona comercializado fuera de EE.UU.; Goodman 14e no detalla pauta numérica ni existen etiquetas activas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-CANRENOATO-POTASIO",
        "inn_es": "Canrenoato de potasio",
        "goodman_pages": "pp. 1050, 1052",
        "reason": "Profármaco hidrosoluble IV de canrenona sin aprobación FDA ni posología numérica en Goodman 14e; 0 etiquetas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-NESIRITIDA",
        "inn_es": "Nesiritida",
        "goodman_pages": "pp. 1055-1056",
        "reason": "BNP recombinante discontinuado (estudio ASCEND-HF sin beneficio en mortalidad); Goodman 14e no indica posología numérica y 0 SPL activos en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-CARPERITIDA",
        "inn_es": "Carperitida",
        "goodman_pages": "pp. 1055-1056",
        "reason": "ANP recombinante citado en sección de péptidos natriuréticos (aprobado en Japón, no en EE.UU.) sin dosis numérica en Goodman 14e ni registro openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-LIPRESINA",
        "inn_es": "Lipresina",
        "goodman_pages": "p. 1068 (Cuadro 29-8)",
        "reason": "Lisina-vasopresina sintética citada en Cuadro 29-8 sin esquema adulto numérico en Goodman 14e ni etiquetas activas en openFDA/DailyMed.",
    },
    {
        "drug_id": "DRG-CONIVAPTAN",
        "inn_es": "Conivaptán",
        "goodman_pages": "pp. 1071, 1074, 1076",
        "reason": "Antagonista V1a/V2 IV citado en pp. 1071, 1074 y 1076 sin posología numérica en Goodman 14e y con 0 SPL activos en openFDA/DailyMed al corte 2026-12-28.",
    },
]


def _load(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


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


def _write_ch29_migration(ch29_unit: dict) -> None:
    new_drug_ids = [d["id"] for d in INGREDIENTS]
    new_drug_sql_list = ", ".join(vv.sql_str(x) for x in new_drug_ids)
    new_fam_sql_list = ", ".join(vv.sql_str(f["id"]) for f in FAMILIES)
    new_int_sql_list = ", ".join(vv.sql_str(x["id"]) for x in INTERACTIONS)
    new_ctx_sql_list = ", ".join(vv.sql_str(x["id"]) for x in CONTEXT_RULES)
    new_adr_sql_list = ", ".join(vv.sql_str(x["id"]) for x in ADVERSE_REACTIONS)
    new_alt_sql_list = ", ".join(vv.sql_str(x["id"]) for x in THERAPEUTIC_ALTERNATIVES)
    blocked_new_sql_list = ", ".join(vv.sql_str(x["drug_id"]) for x in BLOCKED_NULL_CH29)

    lines = [
        "-- ============================================================================",
        "-- Migration: 20261228135500_vademecum_ch29.sql",
        "-- Ref: #1355 (Vademécum Nivel 1 — completar CH-29)",
        "-- Source: Goodman & Gilman 14ª ed., Cap. 29 (pp. 1028-1081, Edwin K. Jackson)",
        "--         + Ap. I (pp. 2899, 2910), Cap. 20 (p. 717), Cap. 32 (pp. 1172-1175,",
        "--         1192-1193), Cap. 33 (pp. 1217-1219, 1233) y Cap. 74 (pp. 2738-2739),",
        "--         con relleno exclusivo de NULL adulto vía openFDA (11).",
        "--",
        "-- GOVERNANCE GUARD:",
        "--   * Every new/updated row stays in publication_status = 'pending_clinical_approval'.",
        "--   * 0 rows approved or published; existing 299 published rows (incl. 5 from CH-29)",
        "--     remain untouched.",
        "--   * 13 new blocked molecules keep guardia_adult_dosing = NULL and",
        "--     dosing_source = NULL (dose gate intact).",
        "-- ============================================================================",
        "",
        "BEGIN;",
        "",
        "SET LOCAL lock_timeout = '5s';",
        "SET LOCAL statement_timeout = '120s';",
        "",
        "-- 1) Update CH-29 chapter metadata (status='completed_validated', pending_clinical_approval).",
        _sql_chapter_stmt(ch29_unit),
        "",
        "-- 2) Insert 5 new CH-29 pharmacological families (pending_clinical_approval).",
    ]
    for f in FAMILIES:
        lines.append(_sql_family_stmt(f))

    lines.extend([
        "",
        "-- 3) Insert 31 new CH-29 active ingredients (7 Goodman 14e, 11 FDA label, 13 blocked NULL).",
    ])
    for d in INGREDIENTS:
        lines.append(_sql_ingredient_stmt(d))

    lines.extend(["", "-- 4) Insert 72 new CH-29 interactions (pending_clinical_approval, zero pair duplicates)."])
    for it in INTERACTIONS:
        lines.append(_sql_interaction_stmt(it))

    lines.extend(["", "-- 5) Insert 26 new CH-29 patient context rules (pending_clinical_approval)."])
    for cr in CONTEXT_RULES:
        lines.append(_sql_context_stmt(cr))

    lines.extend(["", "-- 6) Insert 16 new CH-29 adverse reactions (pending_clinical_approval)."])
    for adr in ADVERSE_REACTIONS:
        lines.append(_sql_adr_stmt(adr))

    lines.extend(["", "-- 7) Insert 12 new CH-29 therapeutic alternatives (pending_clinical_approval)."])
    for alt in THERAPEUTIC_ALTERNATIVES:
        lines.append(_sql_alt_stmt(alt))

    lines.extend([
        "",
        "-- 8) Post-condition invariant guard (idempotent; fails closed if anything leaks publication).",
        "DO $verify_ch29$",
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
        "    v_prev_pub_ch29 int;",
        "    v_new_fams_pend int;",
        "    v_new_ints_pend int;",
        "    v_new_ctx_pend int;",
        "    v_new_adr_pend int;",
        "    v_new_alt_pend int;",
        "BEGIN",
        "    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count",
        "    INTO v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt",
        "    FROM public.vademecum_chapters WHERE id = 'CH-29';",
        "",
        "    IF v_ch_status <> 'completed_validated' OR v_ch_pub <> 'pending_clinical_approval'",
        "       OR v_ch_drugs <> 36 OR v_ch_ints <> 86 OR v_ch_ctx <> 30 OR v_ch_adr <> 21 OR v_ch_alt <> 13 THEN",
        "        RAISE EXCEPTION 'CH-29 chapter metadata invariant failed: status=%, pub=%, counts=%/%/%/%/%',",
        "            v_ch_status, v_ch_pub, v_ch_drugs, v_ch_ints, v_ch_ctx, v_ch_adr, v_ch_alt;",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_pub_total",
        "    FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published';",
        "    IF v_pub_total <> 299 THEN",
        "        RAISE EXCEPTION 'CH-29 migration must publish 0 rows (expected 299 approved_published, got %)', v_pub_total;",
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
        "    IF v_new_pend <> 31 OR v_new_goodman <> 7 OR v_new_fda <> 11 OR v_new_blocked <> 13 THEN",
        "        RAISE EXCEPTION 'CH-29 new ingredients invariant failed: pend=%, goodman=%, fda=%, blocked=%',",
        "            v_new_pend, v_new_goodman, v_new_fda, v_new_blocked;",
        "    END IF;",
        "",
        "    IF (",
        "        SELECT count(*) FROM public.vademecum_active_ingredients",
        f"        WHERE id IN ({blocked_new_sql_list})",
        "          AND guardia_adult_dosing IS NULL AND dosing_source IS NULL",
        "          AND publication_status = 'pending_clinical_approval'",
        "    ) <> 13 THEN",
        "        RAISE EXCEPTION 'CH-29 new blocked drugs must keep NULL dosing and stay pending';",
        "    END IF;",
        "",
        "    SELECT count(*) INTO v_prev_pub_ch29",
        "    FROM public.vademecum_active_ingredients",
        "    WHERE id IN ('DRG-FUROSEMIDA', 'DRG-HIDROCLOROTIAZIDA', 'DRG-ESPIRONOLACTONA', 'DRG-EPLERENONA', 'DRG-CLORURO-POTASIO')",
        "      AND publication_status = 'approved_published';",
        "    IF v_prev_pub_ch29 <> 5 THEN",
        "        RAISE EXCEPTION 'Existing 5 published CH-29 drugs must remain approved_published (got %)', v_prev_pub_ch29;",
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
        "    IF v_new_fams_pend <> 5 OR v_new_ints_pend <> 72 OR v_new_ctx_pend <> 26 OR v_new_adr_pend <> 16 OR v_new_alt_pend <> 12 THEN",
        "        RAISE EXCEPTION 'CH-29 child pending counts failed: fams=%, ints=%, ctx=%, adr=%, alt=%',",
        "            v_new_fams_pend, v_new_ints_pend, v_new_ctx_pend, v_new_adr_pend, v_new_alt_pend;",
        "    END IF;",
        "END $verify_ch29$;",
        "",
        "COMMIT;",
        "",
    ])
    MIGRATION_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    # Verify chronological safety BEFORE merging: CH-29 migration (135500) executes before CH-60 (150000)
    # and CH-59 (180000), so CH-29 children must never reference rows introduced in CH-59/CH-60 migrations.
    pre_ingredients = _load(TABLES_DIR / "active_ingredients.json", [])
    pre_families = _load(TABLES_DIR / "families.json", [])
    post_135500_published_allow = {
        "DRG-AZITROMICINA", "DRG-CLARITROMICINA", "DRG-CLINDAMICINA", "DRG-DOXICICLINA",
        "DRG-ERITROMICINA", "DRG-TELITROMICINA", "DRG-GENTAMICINA", "DRG-NITROFURANTOINA",
        "DRG-FOSFOMICINA",
    }
    post_135500_fam_allow = {
        "FAM-LINCOSAMIDAS", "FAM-MACROLIDOS", "FAM-TETRACICLINAS",
        "FAM-AMINOGLUCOSIDOS", "FAM-ANTISEPTICOS-URINARIOS",
    }
    post_135500_drugs = {
        d["id"] for d in pre_ingredients
        if d.get("primary_chapter_id") in {"CH-59", "CH-60"} and d["id"] not in post_135500_published_allow
    }
    post_135500_fams = {
        f["id"] for f in pre_families
        if f.get("source_chapter_id") in {"CH-59", "CH-60"} and f["id"] not in post_135500_fam_allow
    }
    for it in INTERACTIONS:
        if it.get("target_drug_id") in post_135500_drugs or it.get("drug_a_id") in post_135500_drugs:
            print(f"TIMELINE VIOLATION in {it['id']}: references post-135500 drug", file=sys.stderr)
            return 1
        if it.get("target_family_id") in post_135500_fams or it.get("target_family_id") == "FAM-PEPTIDOS-NATRIURETICOS":
            print(f"TIMELINE/ORPHAN VIOLATION in {it['id']}: target_family_id={it.get('target_family_id')}", file=sys.stderr)
            return 1
    for alt in THERAPEUTIC_ALTERNATIVES:
        if alt["problematic_drug_id"] in post_135500_drugs or alt["alternative_drug_id"] in post_135500_drugs:
            print(f"TIMELINE VIOLATION in {alt['id']}: references post-135500 drug", file=sys.stderr)
            return 1

    audit = merge_chapter.apply_chapter_bundle(
        chapter_id="CH-29",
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
        print(f"CH-29 VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    # Strict invariants: expected global counts, 0 updates to existing records,
    # exact dosing gate split (18 dosed + 13 blocked NULL), 0 orphan target families.
    if (
        len(families) != 147
        or len(ingredients) != 559
        or len(interactions) != 902
        or len(context_rules) != 469
        or len(adrs) != 311
        or len(alternatives) != 201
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

    goodman_new = [d for d in INGREDIENTS if d.get("dosing_source") == "Goodman 14e"]
    fda_new = [d for d in INGREDIENTS if d.get("dosing_source") == "FDA label"]
    dosed_new = [d for d in INGREDIENTS if vv.has_actual_adult_dose(d.get("guardia_adult_dosing"))]
    blocked_new = [d for d in INGREDIENTS if not vv.has_actual_adult_dose(d.get("guardia_adult_dosing"))]
    if (
        len(goodman_new) != 7
        or len(fda_new) != 11
        or len(dosed_new) != 18
        or len(blocked_new) != 13
        or any(d.get("guardia_adult_dosing") is not None or d.get("dosing_source") is not None for d in blocked_new)
    ):
        print(
            f"DOSE GATE SPLIT FAILED: goodman={len(goodman_new)}, fda={len(fda_new)}, "
            f"dosed={len(dosed_new)}, blocked={len(blocked_new)}",
            file=sys.stderr,
        )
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
    if len(pub_ids) != 456:
        print(f"EXPECTED 456 pub_ids, got {len(pub_ids)}", file=sys.stderr)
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

    ch29_unit = next(u for u in inventory["units"] if u["id"] == "CH-29")
    _write_ch29_migration(ch29_unit)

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
        "issue_ref": "#1355",
        "source_pdf": {
            "edition": "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed.",
            "chapter": "CAPÍTULO 29: Fármacos que afectan la función excretora renal",
            "author": "Edwin K. Jackson",
            "pages_pdf": "1028-1081",
            "page_count": 54,
            "appendix_i_pages_used": [2899, 2910],
            "cross_chapter_pages_consulted": [717, 1172, 1173, 1174, 1175, 1192, 1193, 1217, 1218, 1219, 1233, 2738, 2739],
        },
        "frozen_denominator": {
            "prior_parametric_estimate_new": {
                "ingredients": 38,
                "interactions": 46,
                "note": "Estimación paramétrica previa; no es dato.",
            },
            "existing_loaded": {
                "families": 2,
                "active_ingredients": 5,
                "interactions": 14,
                "patient_context_rules": 4,
                "adverse_reactions": 5,
                "therapeutic_alternatives": 1,
            },
            "new_added_ch29": {
                "families": len(FAMILIES),
                "active_ingredients": len(INGREDIENTS),
                "interactions": len(INTERACTIONS),
                "patient_context_rules": len(CONTEXT_RULES),
                "adverse_reactions": len(ADVERSE_REACTIONS),
                "therapeutic_alternatives": len(THERAPEUTIC_ALTERNATIVES),
            },
            "frozen_total_ch29": {
                "families": sum(1 for f in families if f["source_chapter_id"] == "CH-29"),
                "active_ingredients": ch29_unit["drugs_extracted"],
                "interactions": ch29_unit["interactions_count"],
                "patient_context_rules": ch29_unit["context_rules_count"],
                "adverse_reactions": ch29_unit["adverse_rx_count"],
                "therapeutic_alternatives": ch29_unit["alternatives_count"],
            },
        },
        "dosing_breakdown_new_31": {
            "goodman_14e_numeric": [
                {"drug_id": d["id"], "inn_es": d["inn_es"], "source_pages": d["source_pages"]}
                for d in goodman_new
            ],
            "fda_label_for_goodman_null": FDA_SOURCES_CH29,
            "blocked_explicit_null_dose_gate": BLOCKED_NULL_CH29,
        },
        "existing_ch29_untouched": {
            "published_drugs_5": [
                "DRG-CLORURO-POTASIO",
                "DRG-EPLERENONA",
                "DRG-ESPIRONOLACTONA",
                "DRG-FUROSEMIDA",
                "DRG-HIDROCLOROTIAZIDA",
            ],
            "families_2": [
                "FAM-AHORRADORES-POTASIO",
                "FAM-DIURETICOS-ASA-TIAZIDA",
            ],
            "interactions_14": [
                "INT-T181-A2-037", "INT-T181-A2-038", "INT-T181-A2-039", "INT-T181-A2-040",
                "INT-T181-A2-041", "INT-T181-A2-042", "INT-T181-A2-043", "INT-T181-A2-044",
                "INT-T181-A2-045", "INT-T181-A2-047",
                "INT-WIN-001", "INT-WIN-002", "INT-WIN-003", "INT-WIN-004",
            ],
            "patient_context_rules_4": [
                "CTX-T181-A2-002", "CTX-T181-A2-003", "CTX-T181-A2-008", "CTX-WIN-001",
            ],
            "adverse_reactions_5": [
                "ADR-T181-A2-001", "ADR-T181-A2-002", "ADR-T181-A2-003", "ADR-T181-A2-004", "ADR-WIN-001",
            ],
            "therapeutic_alternatives_1": [
                "ALT-T181-A2-001",
            ],
        },
        "excluded_or_cross_chapter_compounds": {
            "other_primary_chapters": [
                "Dapagliflozina, Empagliflozina, Canagliflozina, Ertugliflozina, Ipragliflozina, Luseogliflozina, Remogliflozina, Tofogliflozina (inhibidores SGLT2, pp. 1054-1055) -> CH-51",
                "Teofilina, Cafeína, Teobromina (metilxantinas, p. 1056) -> CH-44",
                "Dorzolamida, Brinzolamida (inhibidores tópicos de anhidrasa carbónica, p. 1040; Cap. 74 pp. 2738-2739) -> CH-74",
            ],
            "experimental_or_brief_mentions": [
                "Xipamida (diurético semejante a tiazida citado puntualmente fuera de cuadro posológico sin ficha clínica)",
                "Inhibidores experimentales de cinasas WNK/SPAK/OSR1, inhibidores de canales ROMK y pendrina, y 8-aminoguanosina (en investigación preclínica/temprana, p. 1056)",
            ],
        },
        "deferred_cross_chapter_interactions": [
            "Tiazidas / Acuareticos x Demeclociclina (CH-60, migración 20261228150000 posterior a CH-29 20261228135500)",
            "Diuréticos de asa / Manitol x Cisplatino, Carboplatino, Paclitaxel (CH-70, pp. 1041, 1045) — pendiente PR CH-70",
            "Diuréticos de asa / Tiazidas x Anfotericina B (CH-61, pp. 1045, 1047) — pendiente PR CH-61",
            "Tiazidas x Clorpropamida (CH-51, p. 1048) — pendiente PR CH-51",
            "Diuréticos que producen hipopotasemia x Dofetilida y Sotalol (CH-34, pp. 1045, 1047) — pendiente PR CH-34",
            "Tiazidas x Diazóxido (CH-32, p. 1048) — pendiente PR CH-32",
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
    (CHAPTERS_DIR / "CH-29.audit.json").write_text(
        json.dumps(enriched_audit, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    cov = inventory["coverage"]
    print(
        f"CH-29 EXTRACTION OK: {cov['completed_units']}/{len(inventory['units'])} units "
        f"({cov['page_coverage_pct']}% pages), {cov['validated_monograph_drugs']} drugs "
        f"(+{cov['interaction_trigger_drugs']} triggers), {cov['interactions_count']} interactions, "
        f"{cov['patient_context_rules_count']} ctx, {cov['adverse_reactions_count']} adr, "
        f"{cov['therapeutic_alternatives_count']} alt. Migration: {MIGRATION_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
